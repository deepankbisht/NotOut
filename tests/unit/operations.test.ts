import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {test} from "node:test";
import {serviceFailure} from "../../lib/service-failure";
import {simulationSettings} from "../../lib/simulation-settings";
import {stackSettings} from "../../scripts/stack-settings.mjs";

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

test("only the isolated burst benchmark raises local queue and quota defaults", () => {
  for (const mode of ["preview", "wifi", "test"]) {
    assert.deepEqual(simulationSettings(stackSettings(mode, {})), simulationSettings({}));
  }
  const config = stackSettings("load", {});
  assert.equal(config.CRICKET_DISPOSABLE, "1");
  assert.equal(simulationSettings(config).queue, 10_000);
  assert.equal(simulationSettings(config).limit, 12_000);
});
