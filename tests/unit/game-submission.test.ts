import assert from "node:assert/strict";
import {test} from "node:test";
import {readGameSubmission} from "../../lib/game-submission";
import {practiceLineup} from "../lineups";

const url = "http://localhost/api/game";
const headers = {"Content-Type": "application/json; charset=utf-8"};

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
