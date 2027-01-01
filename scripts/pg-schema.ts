import {randomBytes, timingSafeEqual} from "node:crypto";
import {DatabaseSync} from "node:sqlite";
import {Client} from "pg";

// Only these fixed operator instructions may be printed by the migration CLI.
export class MigrationInputError extends Error {}

const schema = `
  CREATE SCHEMA IF NOT EXISTS cricket;
  CREATE TABLE IF NOT EXISTS cricket.settings (
    id integer PRIMARY KEY CHECK(id=1), signing_key bytea NOT NULL CHECK(octet_length(signing_key)=32)
  );
  CREATE TABLE IF NOT EXISTS cricket.reports (
    id uuid PRIMARY KEY, created bigint NOT NULL, kind text NOT NULL, board text NOT NULL,
    version text NOT NULL, day text NOT NULL, team_name text NOT NULL, matched_browser text NOT NULL,
    UNIQUE (kind, board, version, day, team_name, matched_browser)
  );
  CREATE INDEX IF NOT EXISTS reports_pending ON cricket.reports (created, id);
  CREATE TABLE IF NOT EXISTS cricket.runs (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    version text NOT NULL, day text NOT NULL, browser text NOT NULL, team_name text COLLATE "C" NOT NULL,
    stage text NOT NULL, wins integer NOT NULL, league_wins integer NOT NULL,
    team_rating double precision NOT NULL, nrr double precision NOT NULL,
    public_xi text, result text NOT NULL,
    UNIQUE (version, day, browser)
  );
  ALTER TABLE cricket.runs ADD COLUMN IF NOT EXISTS name_pending boolean NOT NULL DEFAULT false;
  CREATE INDEX IF NOT EXISTS daily_leaders ON cricket.runs
    (version, day, wins DESC, team_rating DESC, nrr DESC, team_name, id);
  CREATE INDEX IF NOT EXISTS all_leaders ON cricket.runs
    (version, wins DESC, team_rating DESC, nrr DESC, day, team_name, id);
  CREATE INDEX IF NOT EXISTS my_runs ON cricket.runs
    (browser, version, wins DESC, team_rating DESC, nrr DESC, day);
  CREATE TABLE IF NOT EXISTS cricket.previous (
    day text NOT NULL, browser text NOT NULL, team_name text COLLATE "C" NOT NULL,
    stage text NOT NULL, stage_rank integer NOT NULL, wins integer NOT NULL, points double precision NOT NULL,
    result text NOT NULL, PRIMARY KEY (day, browser)
  );
  CREATE INDEX IF NOT EXISTS previous_leaders ON cricket.previous (stage_rank DESC, points DESC, day, team_name);
  CREATE INDEX IF NOT EXISTS previous_browser ON cricket.previous (browser);
`;

// Run once before rolling out a new deployment. Never change the signing key of a live leaderboard.
export async function migratePostgres(connectionString: string, source?: string) {
  const db = new Client({connectionString, connectionTimeoutMillis: 5000});
  const sqlite = source ? new DatabaseSync(source, {readOnly: true}) : undefined;
  try {
    await db.connect();
    await db.query("BEGIN");
    await db.query("SELECT pg_advisory_xact_lock(100, 1411)");
    await db.query(schema);
    const lz4 = await db.query("SELECT 1 FROM pg_settings WHERE name='default_toast_compression' AND 'lz4'=ANY(enumvals)");
    if (lz4.rowCount) await db.query("ALTER TABLE cricket.runs ALTER COLUMN result SET COMPRESSION lz4");
    const current = (await db.query("SELECT signing_key FROM cricket.settings WHERE id=1")).rows[0];
    const counts = {runs: 0, previous: 0};
    if (sqlite && ![5, 6].includes(Number(sqlite.prepare("PRAGMA user_version").get()?.user_version))) {
      throw new MigrationInputError("Use a backup of the v5 or v6 SQLite leaderboard");
    }
    const sourceKey = sqlite?.prepare("SELECT signing_key FROM game_settings WHERE id=1").get()?.signing_key;
    if (sqlite && !(sourceKey instanceof Uint8Array)) throw new MigrationInputError("Missing source signing key");
    if (sourceKey instanceof Uint8Array && current && !timingSafeEqual(sourceKey, current.signing_key)) {
      throw new MigrationInputError("Import requires a fresh PostgreSQL database");
    }
    if (!current) {
      await db.query("INSERT INTO cricket.settings VALUES (1,$1)", [sourceKey ?? randomBytes(32)]);
      if (sqlite) {
        if (sqlite.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='reports'").get()) {
          for (const row of sqlite.prepare("SELECT * FROM reports").iterate()) {
            await db.query("INSERT INTO cricket.reports VALUES ($1,$2,$3,$4,$5,$6,$7,$8)",
              [row.id,row.created,row.kind,row.board,row.version,row.day,row.team_name,row.matched_browser]);
          }
        }
        // Keep at most one complete scorecard in memory. Any failure rolls back the entire import.
        for (const row of sqlite.prepare("SELECT * FROM league_entries ORDER BY rowid").iterate()) {
          await db.query(`INSERT INTO cricket.runs
            (version,day,browser,team_name,stage,wins,league_wins,team_rating,nrr,public_xi,result,name_pending)
            VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
          [row.version,row.day,row.browser,row.team_name,row.stage,row.wins,row.league_wins,
            row.team_rating,row.nrr,row.public_xi,row.result,Boolean(row.name_pending)]);
          counts.runs++;
        }
        for (const row of sqlite.prepare("SELECT * FROM entries ORDER BY rowid").iterate()) {
          await db.query("INSERT INTO cricket.previous VALUES ($1,$2,$3,$4,$5,$6,$7,$8)",
            [row.day,row.browser,row.team_name,row.stage,row.stage_rank,row.wins,row.points,row.result]);
          counts.previous++;
        }
      }
    }
    await db.query("COMMIT");
    return {initialized: !current, ...counts};
  } catch (error) {
    await db.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    sqlite?.close();
    await db.end();
  }
}
