import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {mkdtempSync, rmSync, writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {test} from "node:test";
import {defaultDatabasePath} from "../../lib/local-database.mjs";
import {serviceFailure} from "../../lib/service-failure";
import {simulationSettings} from "../../lib/simulation-settings";
import {stackSettings} from "../../scripts/stack-settings.mjs";
import {supportLink} from "../../lib/support";
import {checkConfig, warnings} from "../../ops/checks.mjs";
import {applyCapacity, capacity} from "../../ops/capacity.mjs";
import {retryInstruction, retrySeconds} from "../../app/game-request";
import {GameMetrics} from "../../lib/game-metrics";

test("new installations use NotOut while existing SQLite leaderboards stay in place", t => {
  const dir = mkdtempSync(join(tmpdir(), "notout-path-"));
  t.after(() => rmSync(dir, {recursive: true, force: true}));
  const current = join(dir, "notout.sqlite");
  const original = join(dir, "100xcricket.sqlite");
  assert.equal(defaultDatabasePath(dir), current);
  writeFileSync(original, "");
  assert.equal(defaultDatabasePath(dir), original);
  writeFileSync(current, "");
  assert.equal(defaultDatabasePath(dir), current);
});

test("explicit busy responses defer retries while ambiguous failures still allow Daily recovery", () => {
  const headers = {"Retry-After": "3"};
  assert.match(retryInstruction(new Response(null, {status: 503, headers}))!.message, /busy/);
  assert.match(retryInstruction(new Response(null, {status: 429}))!.message, /Too many/);
  assert.equal(retryInstruction(new Response(null, {status: 503})), undefined);
  assert.equal(retryInstruction(new Response(null, {status: 200, headers})), undefined);
});

test("rate limit hints handle dates, seconds, missing headers and extreme values", () => {
  assert.equal(retrySeconds("10"), 10);
  assert.equal(retrySeconds("Thu, 01 Jan 1970 00:00:10 GMT", 4001), 6);
  assert.equal(retrySeconds(null), 3);
  assert.equal(retrySeconds("invalid"), 3);
  assert.equal(retrySeconds("1000000"), 3600);
});

test("operator contact is optional and rejects script URLs, credentials and header injection", () => {
  assert.equal(supportLink("help@example.org"), "mailto:help@example.org");
  assert.equal(supportLink("https://example.org/help"), "https://example.org/help");
  for (const input of [undefined, "", "http://example.org", "https://secret@example.org", "javascript:alert(1)",
    "a@b.com\r\nBcc:c@d.com"]) assert.equal(supportLink(input), undefined);
});

test("production refuses to silently fall back to local services or unencrypted remote data", () => {
  const config = {CRICKET_DATABASE_URL: "postgresql://app:private@db.example/game?sslmode=verify-full",
    CRICKET_REDIS_URL: "rediss://cache.example:6379", CRICKET_ORIGIN: "https://game.example", CRICKET_NAMESPACE: "live"};
  assert.doesNotThrow(() => checkConfig(config));
  for (const change of [{CRICKET_DATABASE_URL: ""}, {CRICKET_REDIS_URL: "redis://cache.example"},
    {CRICKET_ORIGIN: "http://game.example"}, {CRICKET_NAMESPACE: ""}, {CRICKET_DISPOSABLE: "1"},
    {CRICKET_DATABASE_URL: "postgresql://app:private@db.example/game"},
    {CRICKET_DATABASE_URL: "postgresql://app:private@db.example/game?sslmode=verify-full&sslmode=disable"}]) {
    assert.throws(() => checkConfig({...config, ...change}), error => !String(error).includes("private"));
  }
});

test("operations watcher detects sustained failure and excludes old requests after recovery", () => {
  const metrics = new GameMetrics();
  const before = metrics.text(0);
  for (let i = 0; i < 12; i++) metrics.begin("POST")(i < 4 ? 503 : 200);
  const burst = metrics.text(401);
  assert.deepEqual(warnings(before, burst, 512), ["queue", "server-errors"]);
  assert.deepEqual(warnings(burst, metrics.text(0), 512), []);
  const saturated = metrics.text(0, 3);
  assert.deepEqual(warnings(burst, saturated, 512), ["postgres-waiting"]);
  const limited = new GameMetrics();
  limited.begin("GET")(429);
  assert.deepEqual(warnings(burst, limited.text(0), 512), ["rate-limited"]);
  assert.deepEqual(warnings("", limited.text(0).replace('le="2"} 1', 'le="2"} 0'), 512),
    ["rate-limited", "slow-GET"]);
  assert.throws(() => warnings("", "invalid", 512));
});

test("service diagnostics exclude connection strings, request data and unknown error codes", () => {
  const detail = {code: "ECONNREFUSED", message: "postgres://user:secret@private", detail: "team", stack: "cookie"};
  assert.deepEqual(serviceFailure("readiness", detail), {event: "readiness", code: "ECONNREFUSED"});
  for (const error of [null, "team", {code: "secret"}, {code: detail}, new Error("private")]) {
    assert.deepEqual(serviceFailure("submission", error), {event: "submission", code: "UNKNOWN"});
  }
});

test("migration failures emit a safe diagnostic even when connection parsing fails", () => {
  const run = spawnSync(process.execPath, ["--import", "tsx", "scripts/migrate.ts"], {
    env: {NODE_ENV: "test", CRICKET_DATABASE_URL: "postgres://user:synthetic-private-value@[invalid"},
    encoding: "utf8",
  });
  assert.equal(run.status, 1);
  assert.doesNotMatch(run.stderr, /synthetic-private-value/);
  assert.match(run.stderr, /event: 'migration', code: 'UNKNOWN'/);
});

test("readiness and simulation use the same bounded worker settings", () => {
  const valid = {CRICKET_WORKERS: "2", CRICKET_QUEUE_LIMIT: "42", CRICKET_RUNS_PER_MINUTE: "1500"};
  assert.deepEqual(simulationSettings(valid), {threads: 2, queue: 42, limit: 1500});
  for (const overrides of [{CRICKET_WORKERS: "0"}, {CRICKET_WORKERS: "33"}, {CRICKET_QUEUE_LIMIT: "20001"},
    {CRICKET_QUEUE_LIMIT: "8.3"}, {CRICKET_RUNS_PER_MINUTE: "invalid"}, {CRICKET_RUNS_PER_MINUTE: "-1"}]) {
    assert.throws(() => simulationSettings({...valid, ...overrides}));
  }
});

test("the deployment launcher rejects stale overrides and has room for a 10k peak across two replicas", () => {
  const env = {};
  applyCapacity(env);
  const {threads, queue, limit} = simulationSettings(env);
  assert.equal(threads, 2);
  assert.ok(queue * 2 >= 10000 && limit >= 10000);
  assert.equal(capacity.CRICKET_COMPACT_RUNS, "1");
  for (const key of Object.keys(capacity)) assert.throws(() => applyCapacity({[key]: "0"}));
});

test("load does not inject benchmark-only settings", () => {
  assert.deepEqual(stackSettings("load", {}), stackSettings("test", {}));
  for (const mode of ["preview", "wifi", "test", "load"]) {
    assert.deepEqual(simulationSettings(stackSettings(mode, {})), simulationSettings({}));
  }
});
