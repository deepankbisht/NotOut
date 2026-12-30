import assert from "node:assert/strict";
import {test} from "node:test";
import {gzipSync, zstdCompressSync, zstdDecompressSync} from "node:zlib";
import {packRun, packedResponse, unpackRun} from "../../lib/run-codec";
import {simulate} from "../../lib/simulation-worker";
import {practiceLineup, practiceScenarios} from "../lineups";

test("packed and plain results round-trip exactly, including UTF-8 names and Super Overs", async () => {
  const lineup = practiceLineup("दिल्ली XI 🏆");
  const result = simulate({lineup, seed: practiceScenarios.repeatSuperOver, compact: true});
  assert.ok(JSON.parse(result.json).matches.some((m: {superOvers?: unknown[]})=>m.superOvers?.length===2));
  assert.ok(result.packed);
  assert.ok(result.packed.startsWith("zstd2:"));
  const body = packedResponse(result.packed, "gzip, deflate, br, zstd");
  assert.ok(body);
  assert.equal(zstdDecompressSync(body).toString(), '{"result":' + result.json + "}");
  for (const value of [null, "gzip", "zstd;q=0", "notzstd"]) assert.equal(packedResponse(result.packed, value), undefined);
  assert.equal(await unpackRun("zstd1:" + zstdCompressSync(result.json).toString("base64")), result.json);
  const legacy = "gzip1:" + gzipSync(result.json).toString("base64");
  assert.equal(await unpackRun(legacy), result.json);
  await assert.rejects(unpackRun("zstd1:" + zstdCompressSync("X".repeat(1024 * 1024 + 1)).toString("base64")));
  assert.ok(result.packed.length < result.json.length / 2);
  assert.equal(await unpackRun(result.packed), result.json);
  assert.equal(await unpackRun(result.json), result.json);
  assert.equal(simulate({lineup, seed: "solo"}).packed, undefined);
  await assert.rejects(unpackRun(result.packed.slice(0, -50)));
  const oversized = JSON.stringify({comment: "a".repeat(1024 * 1024)});
  assert.equal(packRun(oversized), undefined);
});
