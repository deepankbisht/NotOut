import {mkdirSync} from "node:fs";
import {dirname, resolve} from "node:path";
import {DatabaseSync} from "node:sqlite";
import {leagueVersion} from "./rules";
import {scoreTournament, type RatedRun, type RunResult} from "./simulation";

let database: DatabaseSync | undefined;
const ratingRevision = 3;

function store() {
  if (database) return database;
  const file = resolve(/* turbopackIgnore: true */ process.env.CRICKET_DB_PATH || ".local/100xcricket.sqlite");
  mkdirSync(dirname(file), {recursive: true});
  const connection = new DatabaseSync(file);
  connection.exec(`
    PRAGMA busy_timeout=5000;
    PRAGMA journal_mode=WAL;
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
    CREATE INDEX IF NOT EXISTS league_wins_rank
      ON league_entries (version, wins DESC, team_rating DESC, day);
  `);
  updateLeaderboardRatings(connection);
  database = connection;
  return connection;
}

function updateLeaderboardRatings(connection: DatabaseSync) {
  const revision = () => Number(connection.prepare("PRAGMA user_version").get()?.user_version);
  if (revision() >= ratingRevision) return;
  connection.exec("BEGIN IMMEDIATE");
  try {
    if (revision() < ratingRevision) {
      // Update the ranking cache while retaining the original scorecard payload.
      const runs = connection.prepare("SELECT rowid FROM league_entries WHERE version = ?").all(leagueVersion);
      const read = connection.prepare("SELECT result FROM league_entries WHERE rowid = ?");
      const update = connection.prepare("UPDATE league_entries SET team_rating = ? WHERE rowid = ?");
      for (const {rowid} of runs) {
        const result = JSON.parse(read.get(rowid)?.result as string) as RatedRun;
        const {teamRating} = scoreTournament(result.lineup, result.matches);
        update.run(teamRating, rowid);
      }
      connection.exec(`PRAGMA user_version = ${ratingRevision}`);
    }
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
  lineup?: {name: string; captain: boolean; keeper: boolean}[];
}

export function findRun(day: string, browser: string) {
  const record = store().prepare(
    "SELECT result FROM league_entries WHERE version = ? AND day = ? AND browser = ?",
  ).get(leagueVersion, day, browser);
  if (!record) return null;
  const result = JSON.parse(record.result as string) as RatedRun;
  return {...result, ...scoreTournament(result.lineup, result.matches)};
}

export function saveRun(day: string, browser: string, result: RatedRun) {
  const inserted = store().prepare(`
    INSERT INTO league_entries (version, day, browser, team_name, stage, wins, league_wins, team_rating, result)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(version, day, browser) DO NOTHING
  `).run(leagueVersion, day, browser, result.name, result.stage, result.wins, result.leagueWins,
    result.teamRating, JSON.stringify(result));
  return inserted.changes ? result : findRun(day, browser)!;
}

export function rankings(day: string, browser: string, view: RankingView): Ranking[] {
  const records = view === "previous" ? store().prepare(`
    SELECT day, browser, team_name, stage, wins, points AS legacy_points,
      CASE WHEN day < ? THEN result END AS result,
      RANK() OVER (ORDER BY stage_rank DESC, points DESC) AS rank
    FROM entries WHERE day <= ?
    ORDER BY stage_rank DESC, points DESC, day, team_name LIMIT 100
  `).all(day, day) : view === "daily" ? store().prepare(`
    WITH ranked AS (
      SELECT day, browser, team_name, stage, wins, league_wins, team_rating,
        RANK() OVER (ORDER BY wins DESC, team_rating DESC) AS rank,
        ROW_NUMBER() OVER (ORDER BY wins DESC, team_rating DESC, team_name, rowid) AS position
      FROM league_entries WHERE version = ? AND day = ?
    )
    SELECT * FROM ranked WHERE position <= 100 OR browser = ? ORDER BY position
  `).all(leagueVersion, day, browser) : store().prepare(`
    SELECT day, browser, team_name, stage, wins, league_wins, team_rating, result,
      RANK() OVER (ORDER BY wins DESC, team_rating DESC) AS rank
    FROM league_entries WHERE version = ? AND day < ?
    ORDER BY wins DESC, team_rating DESC, day, team_name LIMIT 100
  `).all(leagueVersion, day);

  return records.map((record) => {
    const result = record.result ? JSON.parse(record.result as string) as RunResult : undefined;
    return {
      rank: Number(record.rank), day: String(record.day), name: String(record.team_name), stage: String(record.stage),
      wins: Number(record.wins), mine: record.browser === browser,
      leagueWins: typeof record.league_wins === "number" ? record.league_wins : undefined,
      teamRating: typeof record.team_rating === "number" ? record.team_rating : undefined,
      legacyPoints: typeof record.legacy_points === "number" ? record.legacy_points : undefined,
      lineup: result?.matches[0]?.stats.map((player) => ({
        name: player.name, captain: player.id === result.lineup.captain, keeper: player.id === result.lineup.keeper,
      })),
    };
  });
}
