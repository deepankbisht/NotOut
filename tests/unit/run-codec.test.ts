import assert from "node:assert/strict";
import {test} from "node:test";
import {packRun, unpackRun} from "../../lib/run-codec";
import {simulate} from "../../lib/simulation-worker";
import {practiceLineup} from "../lineups";

test("packed and plain results round-trip exactly, including UTF-8 names and Super Overs", async () => {
  const lineup = practiceLineup("दिल्ली XI 🏆");
  const result = simulate({lineup, seed: "tie-check-99", compact: true});
  assert.ok(result.packed);
  assert.ok(result.packed.length < result.json.length / 2);
  assert.equal(await unpackRun(result.packed), result.json);
  assert.equal(await unpackRun(result.json), result.json);
  assert.equal(simulate({lineup, seed: "solo"}).packed, undefined);
  await assert.rejects(unpackRun(result.packed.slice(0, -50)));
  const oversized = JSON.stringify({comment: "a".repeat(1024 * 1024)});
  assert.equal(packRun(oversized), undefined);
});
