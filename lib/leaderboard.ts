import {mkdirSync} from "node:fs";
import {dirname, resolve} from "node:path";
import {DatabaseSync} from "node:sqlite";
import type {RunResult} from "./simulation";

let database: DatabaseSync | undefined;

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
    CREATE INDEX IF NOT EXISTS entries_rank ON entries (stage_rank DESC, points DESC, day);
    CREATE INDEX IF NOT EXISTS entries_daily_rank ON entries (day, stage_rank DESC, points DESC);
  `);
  database = connection;
  return connection;
}

export interface Ranking {
  rank: number;
  day: string;
  name: string;
  stage: string;
  points: number;
  wins: number;
  mine: boolean;
  lineup?: {name: string; captain: boolean; keeper: boolean}[];
}

export function findRun(day: string, browser: string) {
  const record = store().prepare("SELECT result FROM entries WHERE day = ? AND browser = ?").get(day, browser);
  return record ? JSON.parse(record.result as string) as RunResult : null;
}

export function saveRun(day: string, browser: string, result: RunResult) {
  const inserted = store().prepare(`
    INSERT INTO entries (day, browser, team_name, stage, stage_rank, points, wins, result)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(day, browser) DO NOTHING
  `).run(day, browser, result.name, result.stage, result.stageRank, result.averagePoints,
    result.wins, JSON.stringify(result));
  return inserted.changes ? result : findRun(day, browser)!;
}

export function rankings(day: string, browser: string, allTime: boolean): Ranking[] {
  const projection = allTime ? ", result" : "";
  const scope = allTime ? "day < ?" : "day = ?";
  const records = store().prepare(`
    SELECT day, team_name, stage, points, wins, browser,
      RANK() OVER (ORDER BY stage_rank DESC, points DESC) AS rank ${projection}
    FROM entries WHERE ${scope}
    ORDER BY stage_rank DESC, points DESC, day, team_name
    LIMIT 100
  `).all(day);
  return records.map((record) => {
    const result = record.result ? JSON.parse(record.result as string) as RunResult : undefined;
    return {
      rank: Number(record.rank), day: String(record.day), name: String(record.team_name), stage: String(record.stage),
      points: Number(record.points), wins: Number(record.wins), mine: record.browser === browser,
      lineup: result?.matches[0].stats.map((player) => ({
        name: player.name, captain: player.id === result.lineup.captain, keeper: player.id === result.lineup.keeper,
      })),
    };
  });
}
