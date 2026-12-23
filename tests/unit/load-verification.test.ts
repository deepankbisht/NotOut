import {strict as assert} from "node:assert";
import {test} from "node:test";
import {zstdCompressSync} from "node:zlib";
import verify from "../../scripts/verify-scorecard.mjs";

test("the burst verifier checks the decoded result and rejects swapped or incomplete scorecards", () => {
  const match = {stats: Array(11).fill({}), opponentStats: Array(11).fill({})};
  const result = {name: "Example", lineup: {captain: "captain"}, matches: Array(14).fill(match)};
  const wire = Buffer.from(JSON.stringify({result}));
  const input = {wire, packed: false, name: result.name, captain: result.lineup.captain};
  const compressed = zstdCompressSync(wire);
  assert.equal(verify(input), verify({...input, wire: compressed, packed: true}));
  assert.throws(() => verify({...input, wire: compressed.subarray(0, 20), packed: true}));
  assert.throws(() => verify({...input, name: "Other XI"}), /Scorecard mismatch/);
  assert.throws(() => verify({...input, captain: "someone else"}), /Scorecard mismatch/);
  match.opponentStats.pop();
  assert.throws(() => verify({...input, wire: Buffer.from(JSON.stringify({result}))}), /Scorecard mismatch/);
});
