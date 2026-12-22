import {readFile, writeFile, rename, statfs} from "node:fs/promises";
import {join} from "node:path";
import {warnings} from "./checks.mjs";

const site = URL.parse(process.env.CRICKET_ORIGIN);
if (!site || site.protocol !== "https:" || site.origin !== process.env.CRICKET_ORIGIN ||
    !process.env.STATE_DIRECTORY) throw new Error("Missing monitor configuration");
const capacity = Number(process.env.CRICKET_QUEUE_LIMIT || "512");
const alerts = [];
async function read(url) {
  const res = await fetch(url, {redirect: "error", signal: AbortSignal.timeout(8000)});
  if (!res.ok) throw new Error("Unavailable");
  return res;
}
async function check(port) {
  const base = "http://127.0.0.1:" + port;
  const status = await (await read(base + "/api/health")).json();
  if (status.status !== "ready") throw new Error("Not ready");
  if (port === 3000) return;
  const file = join(process.env.STATE_DIRECTORY, port + ".txt");
  const before = await readFile(file, "utf8").catch(error => {
    if (error.code !== "ENOENT") throw error;
    return "";
  });
  const after = await (await read(base + "/internal/metrics")).text();
  for (const message of warnings(before, after, capacity)) alerts.push({port, message});
  await writeFile(file + ".tmp", after, {mode: 0o600});
  await rename(file + ".tmp", file);
}
async function edge() {
  const [page, board] = await Promise.all([read(site.origin + "/"), read(site.origin + "/api/game?rankings=daily&preview=1")]);
  if (!(await page.text()).includes("<main") || !Array.isArray((await board.json()).rankings)) {
    throw new Error("Invalid page");
  }
}
const probes = [3000, 3101, 3102].map(port => check(port).catch(() => alerts.push({port, message: "unavailable"})));
await Promise.all([...probes, edge().catch(() => alerts.push({message: "https-unavailable"}))]);
const disk = await statfs(".");
if (disk.bavail < disk.blocks * 0.1) alerts.push({message: "low-disk"});
if (alerts.length) {
  console.error(JSON.stringify({event: "cricket-alert", alerts}));
  process.exitCode = 1;
}
