import {test} from "node:test";
import assert from "node:assert/strict";
import {mkdtemp, mkdir, writeFile, readlink, rm} from "node:fs/promises";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {activate} from "../../ops/release.mjs";

test("rollout refuses invalid builds, restores the previous link on probe failure and stops a failed first launch", async t => {
  const root = await mkdtemp(join(tmpdir(), "cricket-rollout-"));
  t.after(() => rm(root, {recursive: true, force: true}));
  const current = join(root, "current");
  const steps: string[] = [];
  let fail = true;
  const restart = async () => {
    const version = await readlink(current);
    steps.push(version);
    if (fail && version.endsWith("v2")) throw new Error("Not ready");
  };
  const rollout = (version: string) => activate(root, version, restart, async () => { steps.push("stop"); });
  await assert.rejects(rollout("../other"));
  await assert.rejects(rollout("missing"));
  assert.deepEqual(steps, []);
  for (const name of ["v1", "v2"]) {
    const path = join(root, "releases", name);
    for (const sub of ["ops", "generated", ".next"]) await mkdir(join(path, sub), {recursive: true});
    for (const file of ["server.js","generated/api.cjs","generated/simulation.cjs","ops/start.mjs","ops/checks.mjs","ops/capacity.mjs","ops/inbox.mjs","ops/monitor.mjs",".next/BUILD_ID"]) {
      await writeFile(join(path, file), name);
    }
  }
  await assert.rejects(rollout("v2"), /Not ready/);
  assert.equal(steps.at(-1), "stop");
  await assert.rejects(readlink(current));
  await rollout("v1");
  const first = await readlink(current);
  await assert.rejects(rollout("v2"), /Not ready/);
  assert.equal(await readlink(current), first);
  assert.deepEqual(steps.slice(-2), ["releases/v2", "releases/v1"]);
  fail = false;
  await rollout("v2");
  assert.equal(await readlink(current), "releases/v2");
});
