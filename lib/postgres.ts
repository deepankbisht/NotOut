import {anonymous, namingLimit, withTeamName} from "./team-name";
import type {RunResult} from "./simulation";
import type {Report} from "./reports";
import {Pool} from "pg";
import {browserId} from "./browser-session";
import type {Board, Ranking, RankingView} from "./leaderboard";
import {publicXI, type StoredRun} from "./ranking-data";
import {leagueVersion} from "./rules";
import {unpackRun} from "./run-codec";
import {boardCache, invalidateBoards} from "./shared-cache";

let pool: Pool | undefined;
let key: Promise<Uint8Array> | undefined;
export const pendingConnections = () => pool?.waitingCount ?? 0;
function database() {
  if (!process.env.CRICKET_DATABASE_URL) throw new Error("Missing PostgreSQL configuration");
  if (!pool) {
    pool = new Pool({connectionString: process.env.CRICKET_DATABASE_URL, max: 12, idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 10_000, statement_timeout: 8000, application_name: "notout"});
    pool.on("error", () => console.error("PostgreSQL connection unavailable"));
  }
  return pool;
}

export async function closeDatabase() {
  await pool?.end();
  pool = undefined;
  key = undefined;
}

export function sessionKey() {
  return key ??= database().query("SELECT signing_key FROM cricket.settings WHERE id = 1").then(({rows}) => {
    const value = rows[0]?.signing_key;
    if (!(value instanceof Uint8Array) || value.length !== 32) throw new Error("Missing signing key");
    return value;
  }).catch((error) => {key = undefined; throw error;});
}

export async function saveReport(report: Report, browser: string) {
  const {id, created, kind, board, version, day, team} = report;
  await database().query(`INSERT INTO cricket.reports (id, created, kind, board, version, day, team_name, matched_browser)
    VALUES ($1,$2,$3,$4,$5,$6,$7, CASE
      WHEN $8::text = '' THEN ''
      WHEN $4::text = 'previous' AND EXISTS (SELECT 1 FROM cricket.previous WHERE day=$6 AND team_name=$7 AND browser=$8) THEN $8
      WHEN $4::text <> 'previous' AND EXISTS (SELECT 1 FROM cricket.runs WHERE version=$5 AND day=$6 AND team_name=$7 AND browser=$8) THEN $8
      ELSE '' END) ON CONFLICT DO NOTHING`, [id, created, kind, board, version, day, team, browser]);
}

export async function checkLeaderboard() {
  const check = await database().query(`SELECT has_table_privilege('cricket.reports', 'INSERT')
    AND has_column_privilege('cricket.runs', 'team_name', 'UPDATE')
    AND has_column_privilege('cricket.runs', 'name_pending', 'UPDATE') AS writable`);
  if (!check.rows[0]?.writable) throw new Error("Ranking or report permissions unavailable");
  await database().query("SELECT nrr, public_xi IS NOT NULL FROM cricket.runs LIMIT 1");
  await sessionKey();
}

export async function claimLegacyBrowser(uuid: string, replacement: string) {
  const result = await database().query(`
    WITH current AS (UPDATE cricket.runs SET browser=$2 WHERE browser=$1 RETURNING 1),
      old AS (UPDATE cricket.previous SET browser=$2 WHERE browser=$1 RETURNING 1)
    SELECT 1 FROM current UNION ALL SELECT 1 FROM old LIMIT 1`, ["legacy:" + browserId(uuid), replacement]);
  if (result.rowCount) await invalidateBoards();
  return Boolean(result.rowCount);
}

export async function findRun(day: string, browser: string): Promise<string | null> {
  const {rows} = await database().query(`
    SELECT result,team_name FROM cricket.runs WHERE version=$1 AND day=$2 AND browser=$3`, [leagueVersion, day, browser]);
  if (!rows[0]) return null;
  const json = await unpackRun(rows[0].result);
  // The original packed scorecard stays intact. Only a published name needs an overlay.
  return rows[0].team_name === anonymous ? json
    : JSON.stringify(withTeamName(JSON.parse(json) as RunResult, rows[0].team_name));
}

type Write = {
  day: string; browser: string; result: StoredRun;
  resolve: (json: string) => void;
  reject: (error: unknown) => void;
};

const waiting: Write[] = [];
let flushTimer: ReturnType<typeof setTimeout> | undefined;

export function saveRun(day: string, browser: string, result: StoredRun) {
  // Coalesce a burst into short commits without holding a transaction during simulation.
  return new Promise<string>((resolve, reject) => {
    waiting.push({day, browser, result, resolve, reject});
    if (waiting.length >= 64) void flush();
    else flushTimer ??= setTimeout(flush, 32);
  });
}

async function flush() {
  clearTimeout(flushTimer);
  flushTimer = undefined;
  const batch = waiting.splice(0);
  const unique = new Map<string, Write>();
  for (const item of batch) {
    const id = item.day + ":" + item.browser;
    if (!unique.has(id)) unique.set(id, item);
  }
  try {
    const params: Array<string | number | boolean> = [];
    // Consistent key order also avoids crossed locks on overlapping batches across replicas.
    const ordered = Array.from(unique.values()).sort((a, b) => a.day.localeCompare(b.day) || a.browser.localeCompare(b.browser));
    const tuples = ordered.map(({day, browser, result}) => {
      const fields = [leagueVersion, day, browser, result.name, result.stage, result.wins, result.leagueWins,
        result.teamRating, result.nrr, result.xi, result.packed ?? result.json, result.name === anonymous];
      return "(" + fields.map(field => "$" + params.push(field)).join(",") + ")";
    });
    const {rows} = await database().query(`
      INSERT INTO cricket.runs (version, day, browser, team_name, stage, wins, league_wins, team_rating, nrr, public_xi, result, name_pending)
      VALUES ${tuples.join(",")} ON CONFLICT (version,day,browser) DO NOTHING RETURNING day,browser`, params);
    if (rows.length) await invalidateBoards();
    const inserted = new Set(rows.map(row => row.day + ":" + row.browser));
    await Promise.all(batch.map(async (item) => {
      const id = item.day + ":" + item.browser;
      // On a race with another replica, read the winning row after the insert committed.
      const saved = inserted.has(id) ? unique.get(id)!.result.json : await findRun(item.day, item.browser);
      if (!saved) throw new Error("Missing committed run");
      item.resolve(saved);
    }));
  } catch (error) {
    for (const item of batch) item.reject(error);
  }
}

type Period = Exclude<RankingView, "previous">;
type Leader = Omit<Ranking, "mine"> & {browser: string};
const byScore = "wins DESC, team_rating DESC, nrr DESC";
const ordered = byScore + ", day, team_name, id";
const columns = "id, day, browser, team_name, stage, wins, league_wins, team_rating, nrr";
const period = (view: Period) => view === "daily" ? "version=$1 AND day=$2" : "version=$1 AND day<=$2";
const better = "(wins,team_rating,nrr) > (me.wins,me.team_rating,me.nrr)";

export async function nameState(day: string, browser: string) {
  const {rows} = await database().query("SELECT team_name,name_pending FROM cricket.runs WHERE version=$1 AND day=$2 AND browser=$3",
    [leagueVersion, day, browser]);
  return rows[0] ? {teamName: String(rows[0].team_name), namePending: Boolean(rows[0].name_pending)} : undefined;
}

export async function nameRun(day: string, browser: string, name: string) {
  // Daily is a subset of All-time with identical score ordering. Checking
  // today's better scores covers either top 100 and leaves tied ranks equal.
  const {rowCount} = await database().query(`
    UPDATE cricket.runs AS me SET team_name=$4, name_pending=false
    WHERE version=$1 AND day=$2 AND browser=$3 AND name_pending
    AND NOT EXISTS (SELECT 1 FROM cricket.runs AS other
      WHERE other.version=me.version AND other.day=me.day
      AND (other.wins,other.team_rating,other.nrr) > (me.wins,me.team_rating,me.nrr)
      LIMIT 1 OFFSET $5)`, [leagueVersion, day, browser, name, namingLimit - 1]);
  if (rowCount) await invalidateBoards();
  return rowCount === 1;
}

export async function positions(day: string, browser: string) {
  const {rows} = await database().query(`
    SELECT me.team_name, me.name_pending, (SELECT count(*)+1 FROM cricket.runs WHERE ${period("daily")} AND ${better}) AS daily,
      (SELECT count(*)+1 FROM cricket.runs WHERE ${period("all")} AND ${better}) AS overall,
      (SELECT count(*) FROM cricket.runs WHERE ${period("daily")}) AS today,
      (SELECT count(*) FROM cricket.runs WHERE ${period("all")}) AS total
    FROM cricket.runs me WHERE version=$1 AND day=$2 AND browser=$3`, [leagueVersion, day, browser]);
  const me = rows[0];
  return me ? {teamName: String(me.team_name), namePending: Boolean(me.name_pending), daily: {rank: Number(me.daily), total: Number(me.today)},
    all: {rank: Number(me.overall), total: Number(me.total)}} : {daily: null, all: null};
}

function leader(row: Record<string, string | number | null>): Leader {
  return {browser: String(row.browser), rank: Number(row.rank), day: String(row.day), name: String(row.team_name),
    stage: String(row.stage), wins: Number(row.wins), leagueWins: Number(row.league_wins),
    teamRating: Number(row.team_rating), nrr: Number(row.nrr),
    lineup: row.lineup ? JSON.parse(String(row.lineup)) : undefined};
}

async function personal(day: string, browser: string, view: Period) {
  const {rows} = await database().query(`
    SELECT me.*, (SELECT count(*)+1 FROM cricket.runs WHERE ${period(view)} AND ${better}) AS rank
    FROM (SELECT ${columns}, CASE WHEN day < $2 THEN public_xi END AS lineup
      FROM cricket.runs WHERE ${period(view)} AND browser=$3 ORDER BY ${ordered} LIMIT 1) me`,
    [leagueVersion, day, browser]);
  return rows[0] && leader(rows[0]);
}

async function leaders(day: string, view: RankingView, preview: boolean): Promise<{total: number; rows: Leader[]}> {
  if (view === "previous") {
    const {rows} = await database().query(`
      SELECT day, browser, team_name, stage, wins, points, CASE WHEN day < $1 THEN result END AS result,
        rank() OVER (ORDER BY stage_rank DESC, points DESC) AS rank,
        (SELECT count(*) FROM cricket.previous WHERE day <= $1) AS total
      FROM cricket.previous WHERE day <= $1 ORDER BY stage_rank DESC, points DESC, day, team_name LIMIT 100`, [day]);
    return {total: Number(rows[0]?.total ?? 0), rows: rows.map((row) => ({
      browser: row.browser, rank: Number(row.rank), name: row.team_name, stage: row.stage, day: row.day,
      wins: row.wins, legacyPoints: row.points, lineup: row.result ? publicXI(JSON.parse(row.result)) : undefined,
    }))};
  }
  // Limit first, then compute ties on at most 100 rows. Never fetch full scorecards for current boards.
  const {rows} = await database().query(`
    WITH top AS MATERIALIZED (
      SELECT ${columns}, CASE WHEN day < $2 AND NOT $3 THEN public_xi END AS lineup
      FROM cricket.runs WHERE ${period(view)} ORDER BY ${ordered} LIMIT $4
    )
    SELECT *, rank() OVER (ORDER BY ${byScore}) AS rank,
      (SELECT count(*) FROM cricket.runs WHERE ${period(view)}) AS total FROM top ORDER BY ${ordered}`,
    [leagueVersion, day, preview, preview ? 5 : 100]);
  return {total: Number(rows[0]?.total ?? 0), rows: rows.map(leader)};
}

export async function rankings(day: string, browser: string, view: RankingView, preview = false): Promise<Board> {
  const {total, rows} = await boardCache([day, view, preview].join(":"), () => leaders(day, view, preview));
  const output = rows.map(({browser: owner, ...row}) => ({...row, mine: owner === browser}));
  if (!preview && view !== "previous" && total > rows.length && !output.some((row) => row.mine)) {
    const mine = await personal(day, browser, view);
    if (mine) {
      const {browser: owner, ...row} = mine;
      output.push({...row, mine: owner === browser});
    }
  }
  return {total, rankings: output};
}
