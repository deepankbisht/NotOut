import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {mkdtempSync, readFileSync, rmSync, writeFileSync} from "node:fs";
import {execFileSync} from "node:child_process";
import {isDeepStrictEqual} from "node:util";
import {Client} from "pg";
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
import {dailyLineup, practiceLineup, rolledLineup} from "./lineups";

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
  sqlite.saveReport({id: "be8441b6-d3a4-4d5c-92bb-08f962295921", kind: "remove", board: "daily", day,
    team: run.name, created: Date.now(), version: "ipl-14-v1"}, session.id);
  sqlite.saveRun(day, "second", {...run, name: "Tie"});
  const db = new DatabaseSync(source);
  db.prepare("INSERT INTO entries VALUES (?,?,?,?,?,?,?,?)").run(day, session.id, run.name, run.stage,
    3, 76, run.wins, JSON.stringify(run));
  db.close();
  const readPending = () => JSON.parse(execFileSync(process.execPath, ["ops/inbox.mjs", "--sqlite", "list"],
    {encoding: "utf8", env: {NODE_ENV: "test", CRICKET_DB_PATH: source}}));
  assert.equal(readPending()[0].matched, true);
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
  // Cross more than one write batch. A repeated browser cannot receive another team's row.
  const burst = Array.from({length: 193}, (_, i) => i % 2 ? first : other);
  const persisted = await Promise.all(burst.map((run, i) => postgres.saveRun("2027-04-01", "batch-" + Math.floor(i / 2), run)));
  assert.ok(persisted.every(json => json === other.json || json === first.json));
  for (let i = 0; i < 192; i += 2) assert.equal(persisted[i], persisted[i + 1]);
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

test("an operator can remove only the matched entry and close unverified reports without deleting scores", async () => {
  const run = (action: string, id?: string) => JSON.parse(execFileSync(process.execPath,
    ["ops/inbox.mjs", action, ...(id ? [id] : [])], {encoding: "utf8", stdio: "pipe",
      env: {NODE_ENV: "test", CRICKET_OPERATOR_DATABASE_URL: process.env.CRICKET_OPERATOR_DATABASE_URL}}));
  const operator = new Client({connectionString: process.env.CRICKET_DATABASE_URL});
  await operator.connect();
  try {
    await operator.query(readFileSync("ops/operator.sql", "utf8"));
    const [report] = run("list");
    assert.equal(report.matched, true);
    assert.ok(!("matched_browser" in report));
    const fakeId = "042cc01a-e57c-432b-b9c4-e8dcc946a83e";
    await operator.query(`INSERT INTO cricket.reports SELECT $1,created,kind,board,version,day,team_name,'' FROM cricket.reports`, [fakeId]);
    assert.throws(() => run("remove", fakeId));
    assert.equal(run("resolve", fakeId).resolved, true);
    await operator.query("UPDATE cricket.runs SET team_name=$1 WHERE browser='second'", [report.team_name]);
    assert.equal(run("remove", report.id).removed, true);
    assert.throws(() => run("remove", report.id));
    const remaining = await operator.query("SELECT browser FROM cricket.runs WHERE team_name=$1 AND day=$2", [report.team_name, report.day]);
    assert.equal(remaining.rowCount, 1);
    assert.equal(remaining.rows[0].browser, "second");
    await operator.query(`INSERT INTO cricket.reports VALUES ($1,1,'name','daily','test','2025-01-01','Example','')`, [fakeId]);
  } finally { await operator.end(); }
});

test("two replicas share a signed session, one ranked insert, cache invalidation and one quota", async () => {
  await withServers(2, async ([first, second]) => {
    const get = async (origin: string, cookie = "", query = "") => {
      const res = await fetch(origin + "/api/game" + query, {headers: {cookie}});
      assert.equal(res.status, 200);
      return res.json();
    };
    const post = (origin: string, cookie: string, data: object) => fetch(origin + "/api/game", {
      method: "POST",
      // Modern browsers offer Zstandard. Both the first response and a concurrent
      // replay must decode to the same JSON through the Next.js web route.
      headers: {cookie, "content-type": "application/json", "accept-encoding": "gzip, deflate, br, zstd"},
      body: JSON.stringify(data),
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
    const practice = rolledLineup((await get(first, quota, "?draw=practice")).seed);
    for (let i = 0; i < 21; i++) {
      const res = await post(i % 2 ? first : second, quota, {mode: "practice", lineup: practice});
      await res.arrayBuffer();
      assert.equal(res.status, i < 20 ? 200 : 429);
      if (i === 20) assert.ok(Number(res.headers.get("retry-after")) > 0);
    }
  });
});

test("a multiplayer room follows signed browser seats across two web replicas", async () => {
  await withServers(2, async ([first,second]) => {
    const post = (origin:string, data:object, cookie="") => fetch(origin+"/api/rooms", {
      method:"POST",headers:{"content-type":"application/json",cookie},body:JSON.stringify(data),
    });
    const created = await post(first,{action:"create",size:2,seconds:30,blind:false,name:"One"});
    assert.equal(created.status,201);
    const cookie = created.headers.get("set-cookie")!.split(";")[0];
    const {room:{code}} = await created.json();
    const joined = await post(second,{action:"join",code,name:"Two"});
    assert.equal(joined.status,200);
    const other = joined.headers.get("set-cookie")!.split(";")[0];
    const responses = await Promise.all([post(first,{action:"ready",code,plan:"balanced",revision:2},other),
      post(second,{action:"ready",code,plan:"death",revision:2},cookie)]);
    assert.deepEqual(responses.map(res=>res.status),[200,200]);
    const started = await post(second,{action:"start",revision:4,code},cookie);
    assert.equal(started.status,200);
    const rolls = await Promise.all([first,second].map(url=>post(url,{action:"roll",code,revision:5},cookie)));
    assert.deepEqual(rolls.map(res=>res.status).sort(),[200,409]);
    const state = await (await fetch(first+"/api/rooms?code="+code,{headers:{cookie:other}})).json();
    assert.equal(state.room.me,1);
    assert.equal(state.room.revision,6);
    assert.ok(Object.keys(state.room.options).length);
  });
});

test("the dedicated game listener enforces the same boundaries and reports only aggregate metrics", async () => {
  await withServers(1, async ([base]) => {
    const api = base + "/api/game";
    const session = await fetch(api);
    const cookie = session.headers.get("set-cookie")!.split(";")[0];
    assert.match(session.headers.get("cache-control")!, /no-store/);
    assert.equal(session.headers.get("x-content-type-options"), "nosniff");
    assert.equal((await fetch(api, {headers: {origin: "https://unrelated.example"}})).status, 403);
    assert.equal((await fetch(api, {method: "DELETE"})).status, 405);
    const post = (body: string) => fetch(api, {method: "POST", headers: {cookie, "content-type": "application/json"}, body});
    assert.equal((await post("invalid")).status, 400);
    assert.equal((await post("X".repeat(8193))).status, 413);
    const {seed} = await (await fetch(api + "?draw=practice", {headers: {cookie}})).json();
    const run = await post(JSON.stringify({mode: "practice", lineup: rolledLineup(seed, "Private nickname")}));
    assert.equal(run.status, 200);
    assert.ok((await run.json()).result.matches.length >= 14);
    const health = await fetch(base + "/api/health");
    assert.equal(health.status, 200);
    assert.equal(health.headers.has("set-cookie"), false);
    const metrics = await (await fetch(base + "/internal/metrics")).text();
    assert.match(metrics, /cricket_requests_total\{method="POST",status="200"\} 1\n/);
    assert.match(metrics, /cricket_request_duration_seconds_count\{method="POST"\} 3\n/);
    assert.match(metrics, /cricket_simulations_total 1\n/);
    assert.match(metrics, /cricket_worker_backlog 0\n/);
    assert.match(metrics, /cricket_postgres_waiting 0\n/);
    assert.ok(!metrics.includes(cookie));
    assert.doesNotMatch(metrics, /Private nickname|cricket_browser|postgresql:|unrelated\.example/);
  }, "api");
});

test("a disposable PostgreSQL backup restores every leaderboard row, session key and sequence", async (t) => {
  const source = new URL(process.env.CRICKET_DATABASE_URL!);
  assert.equal(process.env.CRICKET_DISPOSABLE, "1");
  assert.equal(source.hostname, "127.0.0.1");
  assert.equal(source.pathname, "/cricket");
  assert.equal(source.username, "cricket_app");
  const target = new URL(source);
  target.pathname = "/cricket_restore";
  const dir = mkdtempSync(join(tmpdir(), "cricket-recovery-"));
  t.after(() => rmSync(dir, {recursive: true, force: true}));
  const archive = join(dir, "test.dump");
  const passfile = join(dir, "pgpass");
  writeFileSync(passfile, `${source.hostname}:${source.port}:*:${source.username}:${source.password}\n`, {mode: 0o600});
  const env: NodeJS.ProcessEnv = {NODE_ENV: "test", PATH: process.env.PATH, PGHOST: source.hostname, PGPORT: source.port,
    PGUSER: source.username, PGPASSFILE: passfile, PGCONNECT_TIMEOUT: "5"};
  if (process.env.CRICKET_TEST_OPS === "1") {
    const key = join(dir, "recovery.key");
    execFileSync("age-keygen", ["-o", key], {env, stdio: "pipe"});
    const recipient = execFileSync("age-keygen", ["-y", key], {env, encoding: "utf8"}).trim();
    const file = execFileSync("bash", ["ops/backup.sh"], {encoding: "utf8",
      env: {...env, PGDATABASE: "cricket", BACKUP_DIR: dir, AGE_RECIPIENT: recipient}}).trim();
    assert.ok(file.startsWith(dir + "/") && file.endsWith(".dump.age"));
    const restore = () => execFileSync("bash", ["ops/restore.sh", file], {stdio: "pipe",
      env: {...env, PGDATABASE: "cricket_restore", RESTORE_EMPTY_DATABASE: "cricket_restore", AGE_IDENTITY: key}});
    restore();
    assert.throws(restore, /empty database/);
  } else {
    execFileSync("pg_dump", ["-w", "-Fc", "--file", archive, "cricket"], {env, timeout: 30_000});
    execFileSync("pg_restore", ["-w", "--single-transaction", "--exit-on-error", "--dbname", "cricket_restore", archive],
      {env, timeout: 30_000});
  }
  async function snapshot(url: URL) {
    const client = new Client({connectionString: url.href});
    await client.connect();
    try {
      return {
        reports: (await client.query("SELECT * FROM cricket.reports ORDER BY id")).rows,
        runs: (await client.query("SELECT * FROM cricket.runs ORDER BY id")).rows,
        previous: (await client.query("SELECT * FROM cricket.previous ORDER BY day, browser")).rows,
        key: (await client.query("SELECT signing_key FROM cricket.settings")).rows,
        sequence: (await client.query("SELECT last_value, is_called FROM cricket.runs_id_seq")).rows,
      };
    } finally { await client.end(); }
  }
  const original = await snapshot(source);
  assert.ok(original.reports.length && original.runs.length && original.previous.length && original.key.length);
  // A failed equality assertion must not print the signing key or user records.
  assert.ok(isDeepStrictEqual(await snapshot(target), original), "Restored database differs from the source");
});
