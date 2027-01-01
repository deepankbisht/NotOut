import {anonymous, namingLimit, withTeamName} from "./team-name";
import type {Report} from "./reports";
import {randomBytes} from "node:crypto";
import {chmodSync, closeSync, constants, lstatSync, mkdirSync, openSync} from "node:fs";
import {dirname, resolve} from "node:path";
import {DatabaseSync} from "node:sqlite";
import {defaultDatabasePath} from "./local-database.mjs";
import {leagueRate, publicXI} from "./ranking-data";
import {leagueVersion} from "./rules";
import {scoreTournament, type RatedRun, type RunResult} from "./simulation";
import {browserId, browserUUID} from "./browser-session";

let database: DatabaseSync | undefined;
const schemaRevision = 6;

function prepareFile(file: string) {
  mkdirSync(dirname(file), {recursive: true, mode: 0o700});
  // SQLite inherits the database's permissions when it creates its WAL and shared memory.
  closeSync(openSync(file, constants.O_CREAT | constants.O_RDWR | constants.O_NOFOLLOW, 0o600));
  for (const path of [file, file + "-wal", file + "-shm"]) {
    const stat = lstatSync(path, {throwIfNoEntry: false});
    if (!stat) continue;
    if (!stat.isFile()) throw new Error("Expected a regular database file");
    if (process.platform !== "win32" && (stat.mode & 0o077)) chmodSync(path, 0o600);
  }
}

function store() {
  if (database) return database;
  const file = resolve(/* turbopackIgnore: true */ process.env.CRICKET_DB_PATH || defaultDatabasePath());
  prepareFile(file);
  const connection = new DatabaseSync(file);
  connection.exec(`
    PRAGMA busy_timeout=5000;
    PRAGMA journal_mode=WAL;
    CREATE TABLE IF NOT EXISTS multiplayer_rooms (
      code TEXT PRIMARY KEY, expires INTEGER NOT NULL, snapshot TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS multiplayer_expiry ON multiplayer_rooms(expires);
    CREATE TABLE IF NOT EXISTS reports (
      id TEXT PRIMARY KEY, created INTEGER NOT NULL, kind TEXT NOT NULL, board TEXT NOT NULL,
      version TEXT NOT NULL, day TEXT NOT NULL, team_name TEXT NOT NULL, matched_browser TEXT NOT NULL,
      UNIQUE (kind, board, version, day, team_name, matched_browser)
    );
    CREATE TABLE IF NOT EXISTS entries (
      day TEXT NOT NULL,
      browser TEXT NOT NULL,
      team_name TEXT NOT NULL,
      stage TEXT NOT NULL,
      stage_rank INTEGER NOT NULL,
      points REAL NOT NULL,
      wins INTEGER NOT NULL,
      result TEXT NOT NULL,
      PRIMARY KEY (day, browser)
    );
    CREATE TABLE IF NOT EXISTS league_entries (
      version TEXT NOT NULL,
      day TEXT NOT NULL,
      browser TEXT NOT NULL,
      team_name TEXT NOT NULL,
      stage TEXT NOT NULL,
      wins INTEGER NOT NULL,
      league_wins INTEGER NOT NULL,
      team_rating REAL NOT NULL,
      result TEXT NOT NULL,
      PRIMARY KEY (version, day, browser)
    );
  `);
  migrate(connection);
  database = connection;
  return connection;
}

export function localRoom(code: string) {
  const db = store();
  const now = Date.now();
  db.prepare("DELETE FROM multiplayer_rooms WHERE expires <= ?").run(now);
  const row = db.prepare("SELECT snapshot FROM multiplayer_rooms WHERE code = ?").get(code);
  return row ? String(row.snapshot) : null;
}

export function saveLocalRoom(code: string, previous: string | null, snapshot: string, expires: number) {
  const db = store();
  const now = Date.now();
  if (expires <= now) return false;
  if (previous === null) {
    db.prepare("DELETE FROM multiplayer_rooms WHERE expires <= ?").run(now);
    return db.prepare("INSERT OR IGNORE INTO multiplayer_rooms VALUES (?, ?, ?)").run(code, expires, snapshot).changes === 1;
  }
  return db.prepare("UPDATE multiplayer_rooms SET snapshot = ?, expires = ? WHERE code = ? AND snapshot = ? AND expires > ?")
    .run(snapshot, expires, code, previous, now).changes === 1;
}

export function saveReport(report: Report, browser: string) {
  const {id, created, kind, board, version, day, team} = report;
  const db = store();
  const matched = browser && (board === "previous"
    ? db.prepare("SELECT 1 FROM entries WHERE day=? AND team_name=? AND browser=?").get(day, team, browser)
    : db.prepare("SELECT 1 FROM league_entries WHERE version=? AND day=? AND team_name=? AND browser=?")
      .get(version, day, team, browser));
  db.prepare("INSERT INTO reports VALUES (?,?,?,?,?,?,?,?) ON CONFLICT DO NOTHING")
    .run(id, created, kind, board, version, day, team, matched ? browser : "");
}

export function checkLeaderboard() {
  store().prepare("SELECT nrr, public_xi IS NOT NULL FROM league_entries LIMIT 1").get();
  sessionKey();
}

let signingKey: Uint8Array | undefined;
export function sessionKey() {
  if (!signingKey) {
    const value = store().prepare("SELECT signing_key FROM game_settings WHERE id = 1").get()?.signing_key;
    if (!(value instanceof Uint8Array) || value.length !== 32) throw new Error("Invalid session configuration");
    signingKey = value;
  }
  return signingKey;
}

// Only a previously saved browser may exchange its original cookie, once, for a signed one.
export function claimLegacyBrowser(uuid: string, replacement: string) {
  const db = store();
  const previous = "legacy:" + browserId(uuid);
  if (!db.prepare("SELECT 1 FROM league_entries WHERE browser = ? UNION ALL SELECT 1 FROM entries WHERE browser = ? LIMIT 1")
    .get(previous, previous)) return false;
  db.exec("BEGIN IMMEDIATE");
  try {
    const current = db.prepare("UPDATE league_entries SET browser = ? WHERE browser = ?").run(replacement, previous);
    const older = db.prepare("UPDATE entries SET browser = ? WHERE browser = ?").run(replacement, previous);
    db.exec("COMMIT");
    return Boolean(current.changes || older.changes);
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

function migrate(connection: DatabaseSync) {
  const revision = () => Number(connection.prepare("PRAGMA user_version").get()?.user_version);
  if (revision() >= schemaRevision) return;
  connection.exec("BEGIN IMMEDIATE");
  try {
    if (revision() < 4) {
      // Keep the board independent of the much larger ball-by-ball scorecards.
      connection.exec(`
        ALTER TABLE league_entries ADD COLUMN nrr REAL NOT NULL DEFAULT 0;
        ALTER TABLE league_entries ADD COLUMN public_xi TEXT;
        CREATE INDEX league_overall ON league_entries (version, wins DESC, team_rating DESC, nrr DESC, day, team_name);
        CREATE INDEX league_daily ON league_entries (version, day, wins DESC, team_rating DESC, nrr DESC, team_name);
        CREATE INDEX league_personal ON league_entries (version, browser, wins DESC, team_rating DESC, nrr DESC);
        DROP INDEX IF EXISTS league_wins_rank;
      `);
      const runs = connection.prepare("SELECT rowid FROM league_entries WHERE version = ?").all(leagueVersion);
      const read = connection.prepare("SELECT result FROM league_entries WHERE rowid = ?");
      const update = connection.prepare("UPDATE league_entries SET team_rating = ?, nrr = ?, public_xi = ? WHERE rowid = ?");
      for (const {rowid} of runs) {
        const result = JSON.parse(read.get(rowid)?.result as string) as RatedRun;
        const {teamRating} = scoreTournament(result.lineup, result.matches);
        update.run(teamRating, leagueRate(result), JSON.stringify(publicXI(result)), rowid);
      }
    }
    if (revision() < 5) {
      connection.function("legacy_id", (value) => typeof value === "string" && browserUUID.test(value)
        ? "legacy:" + browserId(value) : value);
      connection.exec(`
        CREATE TABLE game_settings (id INTEGER PRIMARY KEY CHECK (id = 1), signing_key BLOB NOT NULL);
        UPDATE league_entries SET browser = legacy_id(browser);
        UPDATE entries SET browser = legacy_id(browser);
        CREATE INDEX league_browser ON league_entries (browser);
        CREATE INDEX previous_browser ON entries (browser);
      `);
      connection.prepare("INSERT INTO game_settings VALUES (1, ?)").run(randomBytes(32));
    }
    if (revision() < 6) {
      connection.exec("ALTER TABLE league_entries ADD COLUMN name_pending INTEGER NOT NULL DEFAULT 0");
    }
    connection.exec(`PRAGMA user_version = ${schemaRevision}`);
    connection.exec("COMMIT");
  } catch (error) {
    connection.exec("ROLLBACK");
    connection.close();
    throw error;
  }
}

export type RankingView = "daily" | "all" | "previous";

export interface Ranking {
  rank: number;
  day: string;
  name: string;
  stage: string;
  wins: number;
  leagueWins?: number;
  teamRating?: number;
  legacyPoints?: number;
  mine: boolean;
  nrr?: number;
  lineup?: ReturnType<typeof publicXI>;
}

export function findRun(day: string, browser: string) {
  const record = store().prepare(
    "SELECT result, team_name FROM league_entries WHERE version = ? AND day = ? AND browser = ?",
  ).get(leagueVersion, day, browser);
  if (!record) return null;
  const result = JSON.parse(record.result as string) as RatedRun;
  return withTeamName({...result, ...scoreTournament(result.lineup, result.matches)}, String(record.team_name));
}

export function saveRun(day: string, browser: string, result: RatedRun) {
  const inserted = store().prepare(`
    INSERT INTO league_entries (version, day, browser, team_name, stage, wins, league_wins, team_rating, result, nrr, public_xi, name_pending)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(version, day, browser) DO NOTHING
  `).run(leagueVersion, day, browser, result.name, result.stage, result.wins, result.leagueWins,
    result.teamRating, JSON.stringify(result), leagueRate(result), JSON.stringify(publicXI(result)), Number(result.name === anonymous));
  return inserted.changes ? result : findRun(day, browser)!;
}

export function nameState(day: string, browser: string) {
  const row = store().prepare("SELECT team_name, name_pending FROM league_entries WHERE version=? AND day=? AND browser=?")
    .get(leagueVersion, day, browser);
  return row ? {teamName: String(row.team_name), namePending: Boolean(row.name_pending)} : undefined;
}

// Both boards use the same ordering. Every better Daily score also ranks
// above this entry all-time, so a Daily rank > 100 excludes both boards.
export function nameRun(day: string, browser: string, name: string) {
  const updated = store().prepare(`
    UPDATE league_entries AS me SET team_name=?, name_pending=0
    WHERE version=? AND day=? AND browser=? AND name_pending=1
    AND NOT EXISTS (SELECT 1 FROM league_entries AS other
      WHERE other.version=me.version AND other.day=me.day
      AND (other.wins,other.team_rating,other.nrr) > (me.wins,me.team_rating,me.nrr)
      LIMIT 1 OFFSET ?)`).run(name, leagueVersion, day, browser, namingLimit - 1);
  return updated.changes === 1;
}

export type Board = {rankings: Ranking[]; total: number};
export type Position = {rank: number; total: number};
type Period = Exclude<RankingView, "previous">;

const byScore = "wins DESC, team_rating DESC, nrr DESC";
const byPosition = `${byScore}, day, team_name, rowid`;
const fields = "day, browser, team_name, stage, wins, league_wins, team_rating, nrr";
const period = (view: Period) => view === "daily" ? "version = ? AND day = ?" : "version = ? AND day <= ?";

function countEntries(day: string, view: Period) {
  return Number(store().prepare(`SELECT COUNT(*) AS total FROM league_entries WHERE ${period(view)}`)
    .get(leagueVersion, day)?.total);
}

function personalEntry(day: string, browser: string, view: Period, currentOnly = false) {
  // Results show this run's position. The overall board pins the browser's best run.
  const entry = store().prepare(`
    SELECT ${fields}, CASE WHEN day < ? THEN public_xi END AS lineup
    FROM league_entries WHERE ${period(currentOnly ? "daily" : view)} AND browser = ?
    ORDER BY ${byPosition} LIMIT 1
  `).get(day, leagueVersion, day, browser);
  if (!entry) return;
  const rank = store().prepare(`
    SELECT 1 + COUNT(*) AS rank FROM league_entries
    WHERE ${period(view)} AND (wins, team_rating, nrr) > (?, ?, ?)
  `).get(leagueVersion, day, entry.wins, entry.team_rating, entry.nrr);
  return {...entry, rank: Number(rank?.rank)};
}

export function currentPosition(day: string, browser: string, view: Period): Position | null {
  const row = personalEntry(day, browser, view, true);
  return row ? {rank: row.rank, total: countEntries(day, view)} : null;
}

export function rankings(day: string, browser: string, view: RankingView, preview = false): Board {
  if (view === "previous") {
    const records = store().prepare(`
      SELECT day, browser, team_name, stage, wins, points, CASE WHEN day < ? THEN result END AS result,
        RANK() OVER (ORDER BY stage_rank DESC, points DESC) AS rank, COUNT(*) OVER () AS total
      FROM entries WHERE day <= ?
      ORDER BY stage_rank DESC, points DESC, day, team_name LIMIT 100
    `).all(day, day);
    return {total: Number(records[0]?.total ?? 0), rankings: records.map((record) => ({
      rank: Number(record.rank), day: String(record.day), name: String(record.team_name), stage: String(record.stage),
      wins: Number(record.wins), mine: record.browser === browser, legacyPoints: Number(record.points),
      lineup: record.result ? publicXI(JSON.parse(String(record.result))) : undefined,
    }))};
  }

  // Limit the index scan first. Exact ties get the same rank, even at the cutoff.
  const records = store().prepare(`
    WITH leaders AS (
      SELECT rowid AS id, ${fields}, CASE WHEN day < ? THEN public_xi END AS lineup
      FROM league_entries WHERE ${period(view)} ORDER BY ${byPosition} LIMIT ?
    )
    SELECT *, RANK() OVER (ORDER BY ${byScore}) AS rank FROM leaders
    ORDER BY ${byScore}, day, team_name, id
  `).all(preview ? "" : day, leagueVersion, day, preview ? 5 : 100);
  const total = countEntries(day, view);
  if (!preview && total > records.length && !records.some((row) => row.browser === browser)) {
    const mine = personalEntry(day, browser, view);
    if (mine) records.push(mine);
  }
  return {total, rankings: records.map((record) => ({
    rank: Number(record.rank), day: String(record.day), name: String(record.team_name), stage: String(record.stage),
    wins: Number(record.wins), mine: record.browser === browser, leagueWins: Number(record.league_wins),
    teamRating: Number(record.team_rating), nrr: Number(record.nrr),
    lineup: record.lineup ? JSON.parse(String(record.lineup)) : undefined,
  }))};
}
