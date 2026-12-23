import {lstat, mkdir, readlink, symlink, rename, unlink, rmdir} from "node:fs/promises";
import {join} from "node:path";

export async function activate(root, version, restart, stop) {
  if (!version || !/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,95}$/.test(version)) throw new Error("Invalid release ID");
  const target = "releases/" + version;
  const dir = join(root, target);
  if (!(await lstat(dir)).isDirectory()) throw new Error("Expected a release directory");
  for (const name of ["server.js","generated/api.cjs","generated/simulation.cjs","ops/start.mjs",
    "ops/checks.mjs","ops/capacity.mjs","ops/inbox.mjs","ops/monitor.mjs",".next/BUILD_ID"]) {
    const file = await lstat(join(dir, name));
    if (!file.isFile() || !file.size) throw new Error("Incomplete release");
  }
  const lock = join(root, ".activating");
  const current = join(root, "current");
  const temporary = join(lock, "next");
  async function select(path) {
    await symlink(path, temporary);
    await rename(temporary, current);
  }
  await mkdir(lock, {mode: 0o700});
  try {
    const previous = await readlink(current).catch(error => {
      if (error.code !== "ENOENT") throw error;
      return null;
    });
    await select(target);
    try {
      await restart();
    } catch (failure) {
      if (previous) {
        await select(previous);
        await restart();
      } else {
        await stop();
        await unlink(current);
      }
      throw failure;
    }
  } finally {
    await unlink(temporary).catch(error => { if (error.code !== "ENOENT") throw error; });
    await rmdir(lock);
  }
}
