import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {mkdtempSync, rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {test} from "node:test";
import {createClient} from "@redis/client";
import {issueSession, verifySession} from "../lib/browser-session";
import * as sqlite from "../lib/leaderboard";
import * as postgres from "../lib/postgres";
import {closeCache} from "../lib/shared-cache";
import {simulateTournament} from "../lib/simulation";
import {serializeRun} from "../lib/ranking-data";
import {packRun} from "../lib/run-codec";
import {migratePostgres} from "../scripts/pg-schema";
import {withServers} from "../scripts/local-servers";
import {dailyLineup, practiceLineup} from "./lineups";

test("a fresh PostgreSQL import preserves signed sessions, old boards, NRR ties and scorecards", async (t) => {
  const url = process.env.CRICKET_DATABASE_URL!;
  assert.equal(process.env.CRICKET_DISPOSABLE, "1");
  assert.equal(new URL(url).hostname, "127.0.0.1");
  const folder = mkdtempSync(join(tmpdir(), "cricket-migrate-"));
  const source = join(folder, "source.sqlite");
  process.env.CRICKET_DB_PATH = source;
  t.after(async () => {
    await postgres.closeDatabase();
    await closeCache();
    rmSync(folder, {recursive: true, force: true});
  });
  const day = "2025-01-01";
  const session = issueSession(sqlite.sessionKey(), "local");
  const run = simulateTournament(practiceLineup("Imported team"), day);
  sqlite.saveRun(day, session.id, run);
  sqlite.saveRun(day, "second", {...run, name: "Tie"});
  const db = new DatabaseSync(source);
  db.prepare("INSERT INTO entries VALUES (?,?,?,?,?,?,?,?)").run(day, session.id, run.name, run.stage,
    3, 76, run.wins, JSON.stringify(run));
  db.close();
  assert.deepEqual(await migratePostgres(url, source), {initialized: true, runs: 2, previous: 1});
  assert.equal((await migratePostgres(url, source)).initialized, false);
  assert.equal(verifySession(await postgres.sessionKey(), "local", session.cookie), session.id);
  assert.deepEqual(JSON.parse((await postgres.findRun(day, session.id))!), JSON.parse(JSON.stringify(run)));
  const record = await postgres.rankings(day, session.id, "daily");
  assert.deepEqual(record.rankings.map(row => row.rank), [1, 1]);
  assert.ok(record.rankings.every(row => !row.lineup));
  const next = "2025-01-02";
  for (const view of ["previous","all"] as const) {
    const stored = await postgres.rankings(next, session.id, view);
    assert.equal(stored.rankings.find(row => row.mine)?.lineup?.length, 11);
  }
  assert.equal((await postgres.rankings(next, session.id, "daily")).total, 0);
  const first = serializeRun(run);
  const other = serializeRun({...run, name: "Another team"});
  const saved = await Promise.all([
    postgres.saveRun(next, "a", {...first, packed: packRun(first.json)}),
    postgres.saveRun(next, "a", other),
    postgres.saveRun(next, "b", other),
    postgres.saveRun(day, session.id, other),
  ]);
  assert.deepEqual(saved, [first.json, first.json, other.json, first.json]);
  await postgres.saveRun(day, "a", other);
  const reads = await Promise.all(Array.from({length: 40}, (_, n) => {
    if (n % 4 === 0) return postgres.findRun(next, "a");
    if (n % 4 === 1) return postgres.findRun(day, "a");
    if (n % 4 === 2) return postgres.findRun(next, "b");
    return postgres.findRun(day, "unknown");
  }));
  assert.deepEqual(reads, Array.from({length: 10}, () => [first.json, other.json, other.json, null]).flat());
  assert.equal((await postgres.rankings(next, session.id, "daily")).total, 2);
});

test("two replicas share a signed session, one ranked insert, cache invalidation and one quota", async () => {
  await withServers(2, async ([first, second]) => {
    const get = async (origin: string, cookie = "", query = "") => {
      const res = await fetch(origin + "/api/game" + query, {headers: {cookie}});
      assert.equal(res.status, 200);
      return res.json();
    };
    const post = (origin: string, cookie: string, data: object) => fetch(origin + "/api/game", {
      method: "POST", headers: {cookie, "content-type": "application/json"}, body: JSON.stringify(data),
    });
    const initial = await fetch(first + "/api/game");
    const cookie = initial.headers.get("set-cookie")!.split(";")[0];
    const {challenge: {day}} = await initial.json();
    const daily = "?rankings=daily";
    const before = await get(first, cookie, daily);
    const lineup = dailyLineup(day, "Replica A");
    const runs = await Promise.all([first, second].map(async (origin, i) => {
      const res = await post(origin, cookie, {mode: "daily", day, lineup: {...lineup, name: "Club " + i}});
      assert.equal(res.status, 200);
      return (await res.json()).result;
    }));
    assert.deepEqual(runs[0], runs[1]);
    assert.deepEqual((await get(second, cookie)).result, runs[0]);
    const board = await get(first, cookie, daily);
    assert.equal(board.total, before.total + 1);
    assert.equal(board.rankings[0].mine, true);
    const publicBoard = await get(second, "", daily);
    assert.equal(publicBoard.rankings[0].mine, false);
    assert.equal(publicBoard.rankings[0].lineup, undefined);
    assert.equal(publicBoard.rankings[0].browser, undefined);
    const redis = createClient({url: process.env.CRICKET_REDIS_URL});
    await redis.connect();
    try {
      assert.match(await redis.info("stats"), /keyspace_hits:[1-9]/);
      assert.ok((await redis.keys("*:board:*")).length > 0);
    } finally { redis.destroy(); }
    const quota = (await fetch(first + "/api/game")).headers.get("set-cookie")!.split(";")[0];
    for (let i = 0; i < 21; i++) {
      const res = await post(i % 2 ? first : second, quota, {mode: "practice", lineup: practiceLineup()});
      await res.arrayBuffer();
      assert.equal(res.status, i < 20 ? 200 : 429);
      if (i === 20) assert.ok(Number(res.headers.get("retry-after")) > 0);
    }
  });
});
