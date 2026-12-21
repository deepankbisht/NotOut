import assert from "node:assert/strict";
import {test} from "node:test";
import {readGameSubmission} from "../../lib/game-submission";
import {practiceLineup} from "../lineups";
import {simulationLimiter} from "../../lib/simulation-limit";
import {validateLineup} from "../../lib/draft";

test("the local preview respects a configured aggregate simulation budget", () => {
  const reserve = simulationLimiter(2);
  assert.equal(reserve("one", 0), 0);
  assert.equal(reserve("two", 1), 0);
  assert.equal(reserve("three", 10_000), 50);
  assert.equal(reserve("three", 60_000), 0);
});

test("team names keep international text and emoji but reject hidden or reordered labels", () => {
  for (const name of ["भारत XI 🏏", "شاہین", "🏏", "A & B's XI"]) {
    assert.equal(validateLineup(practiceLineup(name), "practice", ""), null);
  }
  for (const name of ["\u200b\u200c", "Home\u202eXI", "One\nTwo", "A\0B", "\ud800"]) {
    assert.match(validateLineup(practiceLineup(name), "practice", "") ?? "", /team name/i);
  }
});

test("simulation limits isolate browsers, cap cookie churn and expire", () => {
  const reserve = simulationLimiter();
  for (let i = 0; i < 20; i++) assert.equal(reserve("one", 0), 0);
  assert.equal(reserve("one", 1000), 59);
  for (let i = 0; i < 980; i++) assert.equal(reserve(String(i), 1000), 0);
  assert.equal(reserve("new", 59_500), 1);
  assert.equal(reserve("one", 60_000), 0);
});

const url = "http://localhost/api/game";
const headers = {"Content-Type": "application/json; charset=utf-8"};

test("the parser closes a stalled body without waiting for another chunk", async (t) => {
  t.mock.timers.enable({apis: ["setTimeout"]});
  let cancelled = false;
  const body = new ReadableStream<Uint8Array>({cancel() { cancelled = true; }});
  const init: RequestInit & {duplex: "half"} = {method: "POST", headers, body, duplex: "half"};
  const submission = readGameSubmission(new Request(url, init));
  t.mock.timers.tick(10_000);
  assert.equal(cancelled, true);
  const result = await submission;
  assert.ok("status" in result);
  assert.equal(result.status, 408);
  assert.equal(body.locked, false);
});

test("the parser accepts UTF-8 across stream chunks", async () => {
  const lineup = practiceLineup("Test XI 🏏");
  const bytes = new TextEncoder().encode(JSON.stringify({mode: "practice", lineup}));
  const body = new ReadableStream({start(controller) {
    for (const byte of bytes) controller.enqueue(Uint8Array.of(byte));
    controller.close();
  }});
  const init: RequestInit & {duplex: "half"} = {method: "POST", headers, body, duplex: "half"};
  const submission = await readGameSubmission(new Request(url, init));
  assert.ok("lineup" in submission);
  assert.equal(submission.lineup.name, lineup.name);
});

test("the parser enforces its byte limit even without Content-Length", async () => {
  let cancelled = false;
  const body = new ReadableStream({
    pull(controller) { controller.enqueue(new Uint8Array(4096)); },
    cancel() { cancelled = true; },
  });
  const init: RequestInit & {duplex: "half"} = {method: "POST", headers, body, duplex: "half"};
  const submission = await readGameSubmission(new Request(url, init));
  assert.ok("status" in submission);
  assert.equal(submission.status, 413);
  assert.equal(cancelled, true);
});
