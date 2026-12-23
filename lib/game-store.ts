import * as sqlite from "./leaderboard";
import * as postgres from "./postgres";
import type {StoredRun} from "./ranking-data";
import {checkCache, reserveReport, reserveShared} from "./shared-cache";
import {simulationLimiter} from "./simulation-limit";
import {simulationSettings, workerPath} from "./simulation-settings";
import {access, constants, stat} from "node:fs/promises";
import type {RatedRun} from "./simulation";

// Local checkouts retain single-process SQLite. A configured deployment never falls back to it.
const scaled = Boolean(process.env.CRICKET_DATABASE_URL);
export const store = scaled ? postgres : {
  ...sqlite,
  positions(day: string, browser: string) {
    return {daily: sqlite.currentPosition(day, browser, "daily"), all: sqlite.currentPosition(day, browser, "all")};
  },
  findRun(day: string, browser: string) {
    const run = sqlite.findRun(day, browser);
    return run ? JSON.stringify(run) : null;
  },
  saveRun(day: string, browser: string, result: StoredRun) {
    return JSON.stringify(sqlite.saveRun(day, browser, JSON.parse(result.json) as RatedRun));
  },
};

async function checkServices() {
  simulationSettings();
  if (scaled && !process.env.CRICKET_REDIS_URL) throw new Error("Configure Redis for the PostgreSQL deployment");
  const [bundle] = await Promise.all([stat(workerPath), access(workerPath, constants.R_OK), store.checkLeaderboard(), checkCache()]);
  if (!bundle.isFile() || !bundle.size) throw new Error("Invalid simulation bundle");
}

// Concurrent probes share the in-flight check, never a cached success.
let probing: Promise<void> | undefined;
export function readiness() {
  return probing ??= checkServices().finally(() => { probing = undefined; });
}

const localReports = simulationLimiter(120, 5);
export function reportWait(browser: string) {
  return scaled ? reserveReport(browser) : localReports(browser);
}

let localLimit: ReturnType<typeof simulationLimiter> | undefined;
export function reserve(browser: string) {
  if (scaled && !process.env.CRICKET_REDIS_URL) throw new Error("Shared limit unavailable");
  if (process.env.CRICKET_REDIS_URL) return reserveShared(browser);
  localLimit ??= simulationLimiter(simulationSettings().limit);
  return localLimit(browser);
}
