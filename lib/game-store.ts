import * as sqlite from "./leaderboard";
import * as postgres from "./postgres";
import type {StoredRun} from "./ranking-data";
import type {Room} from "./room-engine";
import {checkCache, reserveReport, reserveShared, sharedRoom} from "./shared-cache";
import {simulationLimiter} from "./simulation-limit";
import {simulationSettings, workerPath} from "./simulation-settings";
import {access, constants, stat} from "node:fs/promises";
import type {RatedRun} from "./simulation";

// Local checkouts retain single-process SQLite. A configured deployment never falls back to it.
const scaled = Boolean(process.env.CRICKET_DATABASE_URL);
export async function ownsFriendXI(code: string, browser: string, ids: string[]) {
  const snapshot = await (scaled ? sharedRoom(code) : sqlite.localRoom(code));
  if (!snapshot) return false;
  const room = JSON.parse(snapshot) as Room;
  // The playing order can change after the last pick, but membership cannot.
  return room.personal === true && room.phase === "confirm" && room.expires > Date.now()
    && room.members[0] === browser && ids.every(id => room.seats[0].lineup.ids.includes(id));
}

export const store = scaled ? postgres : {
  ...sqlite,
  positions(day: string, browser: string) {
    return {...sqlite.nameState(day, browser), daily: sqlite.currentPosition(day, browser, "daily"), all: sqlite.currentPosition(day, browser, "all")};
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
