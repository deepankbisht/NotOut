import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {mkdirSync, writeFileSync} from "node:fs";
import {zstdDecompressSync} from "node:zlib";
import {Agent, request} from "node:http";
import {availableParallelism, totalmem} from "node:os";
import {capacity} from "../ops/capacity.mjs";
import {Client} from "pg";
import {withServers} from "./local-servers";
import {dailyLineup} from "../tests/lineups";
import {getChallenge} from "../lib/draft";
import {leagueVersion} from "../lib/rules";
import {resolve} from "node:path";
import {Piscina} from "piscina";

const users = Number(process.argv[2]);
const engine = "production";
assert.ok([1000, 10000].includes(users));
const verifiers = new Piscina({filename: resolve("scripts/verify-scorecard.mjs"), minThreads: 2, maxThreads: 2,
  execArgv: [], env: {NODE_ENV: "test"}});
const agents = new Agent({keepAlive: true, maxSockets: 96});
const sockets = Array.from({length: users}, () => new Agent({keepAlive: true, maxSockets: 1}));
type Player = {name: string; origin: string; cookie: string; day: string; digest?: string};
const latencies = {login: [] as number[], submit: [] as number[], restore: [] as number[]};
const failures: Record<string,number> = {};
let compressed = 0, wireBytes = 0;
let peak = 0, sent = 0, inFlight = 0;
let previous = 0;
const now = () => performance.now();
const hash = (s: string) => createHash("sha256").update(s).digest("hex");

function call(origin: string, cookie = "", body?: string, query = "", agent = agents) {
  return new Promise<{text: string; wire: Buffer; packed: boolean; cookie: string}>((resolve, reject) => {
    let pending = false;
    const req = request(origin + "/api/game" + query, {
      agent, method: body ? "POST" : "GET", signal: AbortSignal.timeout(90_000),
      headers: {"Accept-Encoding": "gzip, br, zstd", host: "cricket.example", origin: "https://cricket.example", ...(cookie && {cookie}), ...(body && {"Content-Type": "application/json",
        "Content-Length": Buffer.byteLength(body)})},
    }, (res) => {
      const parts: Buffer[] = [];
      res.on("data", (chunk: Buffer) => parts.push(chunk));
      res.once("error", reject);
      res.once("end", () => {
        if (pending) { pending = false; inFlight--; }
        if (res.statusCode !== 200) return reject(new Error("HTTP " + res.statusCode));
        try {
          const bytes = Buffer.concat(parts);
          const packed = res.headers["content-encoding"] === "zstd";
          if (body) {
            if (packed) compressed++;
            wireBytes += bytes.length;
          }
          resolve({wire: bytes, packed,
            get text() { return (packed ? zstdDecompressSync(bytes, {maxOutputLength: 1024 * 1024}) : bytes).toString(); },
            cookie: res.headers["set-cookie"]?.[0].split(";")[0] ?? ""});
        } catch (error) { reject(error); }
      });
    });
    req.once("finish", () => {
      if (body) {
        pending = true;
        sent++;
        peak = Math.max(peak, ++inFlight);
      }
    });
    req.once("error", (error) => {
      if (pending) { pending = false; inFlight--; }
      reject(error);
    });
    req.end(body);
  });
}

function record(phase: keyof typeof latencies, error: unknown) {
  const message = error instanceof Error ? error.message.slice(0, 80) : "unknown";
  const key = phase + " " + message;
  failures[key] = (failures[key] ?? 0) + 1;
}

async function ramp(limit: number, task: (index: number) => Promise<void>) {
  let next = 0;
  await Promise.all(Array.from({length: limit}, async () => {
    while (next < users) await task(next++);
  }));
}

function summary(times: number[]) {
  const sorted = times.sort((a,b) => a-b);
  const percentile = (p: number) => Math.round(sorted[Math.ceil(sorted.length * p) - 1] ?? 0);
  return {success: sorted.length, p50: percentile(0.5), p95: percentile(0.95), p99: percentile(0.99),
    max: percentile(1)};
}

async function load(origins: string[]) {
  assert.equal(new URL(process.env.CRICKET_DATABASE_URL!).username, "cricket_runtime");
  const profiles = await Promise.all(origins.map(async origin => {
    const metrics = await (await fetch(origin + "/internal/metrics")).text();
    function gauge(key: string) {
      const match = metrics.match(new RegExp("^cricket_" + key + " ([0-9]+)$", "m"));
      assert.ok(match, "Missing " + key);
      return Number(match[1]);
    }
    assert.equal(gauge("production"), 1);
    const observed = {workersPerReplica: gauge("worker_threads"), queueLimit: gauge("queue_limit"),
      quotaPerMinute: gauge("minute_limit"), compactRuns: gauge("compact_runs") === 1};
    assert.deepEqual(observed, {workersPerReplica: Number(capacity.CRICKET_WORKERS),
      queueLimit: Number(capacity.CRICKET_QUEUE_LIMIT), quotaPerMinute: Number(capacity.CRICKET_RUNS_PER_MINUTE),
      compactRuns: capacity.CRICKET_COMPACT_RUNS === "1"});
    return observed;
  }));
  console.log("Verified release listeners", profiles);
  // Prepare legal XIs before opening connections. Keep drafting CPU outside HTTP timings.
  const day = getChallenge().day;
  const count = process.env.CRICKET_DISTINCT_TEAMS === "1" ? users : 64;
  const teams: ReturnType<typeof dailyLineup>[] = [];
  const distinct = new Set<string>();
  for (let i = 0; teams.length < count && i < count * 2; i++) {
    const lineup = dailyLineup(day, "Scale XI", i);
    const key = lineup.ids.join(",");
    if (distinct.has(key)) continue;
    distinct.add(key);
    teams.push(lineup);
    if (!(teams.length % 1000)) console.log("Prepared", teams.length, "different XIs");
  }
  const distinctTeams = distinct.size;
  assert.equal(distinctTeams, count);
  const startedAt = new Date().toISOString();
  const start = now();
  const clients: Player[] = new Array(users);
  await ramp(96, async (i) => {
    const origin = origins[i % origins.length];
    const started = now();
    try {
      // Pre-open one persistent connection per user before releasing the submission barrier.
      const login = await call(origin, "", undefined, "", sockets[i]);
      const {challenge, result} = JSON.parse(login.text);
      if (!login.cookie.startsWith("__Host-cricket_browser=") || result !== null) throw new Error("Unexpected session");
      clients[i] = {name: "Load XI " + i, origin, cookie: login.cookie, day: challenge.day};
      latencies.login.push(now() - started);
    } catch (error) { record("login", error); }
  });
  const online = clients.filter(Boolean);
  assert.ok(online.length > 0);
  assert.equal(new Set(online.map(c => c.cookie)).size, online.length);
  if (online.some(c => c.day !== day)) throw new Error("Daily Draft rolled over during login. Run again.");
  const warmed = sockets.filter(agent => Object.values(agent.freeSockets).some(list => list?.length)).length;
  console.log("Signed in", online.length, "players with", warmed, "warm sockets on", origins.length, "servers");
  const burst = now();
  const progress = setInterval(() => {
    if (previous !== latencies.submit.length) console.log("Sent", sent, "pending", inFlight, "verified", latencies.submit.length);
    previous = latencies.submit.length;
  }, 5000);
  await Promise.all(clients.map(async (player, i) => {
    if (!player) return;
    const submitted = now();
    try {
      const lineup = teams[i % teams.length];
      const data = JSON.stringify({mode: "daily", day, lineup: {...lineup, name: player.name, captain: lineup.ids[i % 11]}});
      const {wire, packed} = await call(player.origin, player.cookie, data, "", sockets[i]);
      player.digest = await verifiers.run({wire, packed, name: player.name, captain: lineup.ids[i % 11]});
      latencies.submit.push(now() - submitted);
    } catch (error) { record("submit", error); }
  }));
  clearInterval(progress);
  const burstMs = Math.round(now() - burst);
  for (const agent of sockets) agent.destroy();
  console.log("Submit phase", summary(latencies.submit), "peak requests awaiting response", peak, failures);

  // Bound verification traffic separately. Read every scorecard back from the other replica.
  await ramp(96, async (i) => {
    const c = clients[i];
    if (!c?.digest) return;
    const started = now();
    try {
      const {text} = await call(origins[(i + 1) % origins.length], c.cookie);
      const marker = text.indexOf(',"result":');
      if (marker < 0 || hash('{' + text.slice(marker+1)) !== c.digest) throw new Error("Saved result mismatch");
      latencies.restore.push(now() - started);
    } catch (error) { record("restore", error); }
  });
  const db = new Client({connectionString: process.env.CRICKET_DATABASE_URL});
  await db.connect();
  let persisted = 0;
  try {
    const records = (await db.query("SELECT count(*) AS count, count(DISTINCT browser) AS browsers FROM cricket.runs WHERE version=$1 AND day=$2", [leagueVersion,day])).rows[0];
    assert.equal(records.count, records.browsers);
    persisted = Number(records.count);
  } finally { await db.end(); }
  const boards = [];
  for (const view of ["daily","all"]) {
    const page = JSON.parse((await call(origins[0],"",undefined,"?rankings=" + view)).text);
    assert.equal(page.total, persisted);
    assert.equal(page.rankings.length, Math.min(persisted,100));
    const names = new Set(page.rankings.map((r: {name:string}) => r.name));
    const outside = online.find(c => c.digest && !names.has(c.name));
    if (outside) {
      const mine = JSON.parse((await call(origins[1],outside.cookie,undefined,"?rankings=" + view)).text);
      assert.ok(mine.rankings.some((r: {mine:boolean;name:string}) => r.mine && r.name === outside.name));
    }
    boards.push(view);
  }
  const report = {startedAt, engine, users, distinctTeams, day, node: process.version, platform: process.platform,
    cpus: availableParallelism(), memoryGiB: totalmem()/2**30, replicas: origins.length, ...profiles[0],
    upstream: "loopback HTTP behind TLS termination", role: "cricket_runtime",
    verifierThreads: 2, warmed, sent, compressed, wireBytes, peakOutstanding: peak, burstMs, elapsedMs: Math.round(now()-start), persisted, boards,
    latencyMs: {login: summary(latencies.login), submit: summary(latencies.submit), restore: summary(latencies.restore)},
    overClientDeadline: {login: latencies.login.filter(n => n > 12_000).length,
      submit: latencies.submit.filter(n => n > 30_000).length, restore: latencies.restore.filter(n => n > 12_000).length},
    failures};
  mkdirSync("reports", {recursive:true});
  const path = "reports/load-" + users + "-" + Date.now() + ".json";
  writeFileSync(path, JSON.stringify(report, null, 2) + "\n");
  console.log(path, JSON.stringify(report));
  if (peak !== users || warmed !== users || sent !== users || persisted !== users || latencies.restore.length !== users || Object.keys(failures).length ||
      Object.values(report.overClientDeadline).some(Boolean)) process.exitCode = 1;
}

withServers(2, load, engine).catch((error) => {console.error(error);process.exitCode=1;}).finally(() => {
  for (const agent of sockets) agent.destroy();
  agents.destroy();
  return verifiers.destroy();
});
