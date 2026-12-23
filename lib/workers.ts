import {simulationSettings, workerPath} from "./simulation-settings";
import {Piscina} from "piscina";
import type {Job} from "./simulation-worker";
import type {StoredRun} from "./ranking-data";

export class QueueFull extends Error {}
let workers: Piscina<Job, StoredRun> | undefined;

// Limit the whole read/simulate/commit cycle. Otherwise thousands of read queries can
// sit in front of the writes and keep entire completed scorecards waiting in memory.
export function admission(capacity: number, backlog: number) {
  let available = capacity;
  const waiting: Array<() => void> = [];
  async function enter<T>(work: () => Promise<T>): Promise<T> {
    if (available) available--;
    else {
      if (waiting.length >= backlog) throw new QueueFull("Server busy");
      await new Promise<void>((resolve) => waiting.push(resolve));
    }
    try { return await work(); }
    finally {
      const next = waiting.shift();
      if (next) next();
      else available++;
    }
  }
  return Object.assign(enter, {depth: () => waiting.length});
}

let enter: ReturnType<typeof admission> | undefined;
export const workerStats = () => ({
  backlog: workers?.queueSize ?? 0, completed: workers?.completed ?? 0,
});
export const queueDepth = () => (enter?.depth() ?? 0) + (workers?.queueSize ?? 0);
export function withCapacity<T>(work: () => Promise<T>) {
  // Bound the entire pipeline while leaving room for two committing batches
  // and a new batch being prepared. One job can retain a complete scorecard.
  enter ??= admission(process.env.CRICKET_DATABASE_URL ? 160 : 24, simulationSettings().queue);
  return enter(work);
}

type Submission = {json: string; packed?: string; wait?: never} | {wait: number; json?: never};
const pendingDaily = new Map<string, Promise<Submission>>();

// Same-day retries on this replica share one queue slot and one quota debit.
// The database still decides the winner of races between replicas.
export function dailySubmission(day: string, browser: string, work: () => Promise<Submission>) {
  const key = day + ":" + browser;
  const existing = pendingDaily.get(key);
  if (existing) return existing;
  const task = withCapacity(work).finally(() => pendingDaily.delete(key));
  pendingDaily.set(key, task);
  return task;
}

export async function runTournament(job: Job) {
  const {queue: maxQueue, threads: maxThreads} = simulationSettings();
  if (!workers) {
    workers = new Piscina<Job, StoredRun>({
      filename: workerPath,
      name: "simulate", maxQueue, minThreads: maxThreads, maxThreads, idleTimeout: 60_000,
      execArgv: [], env: {NODE_ENV: process.env.NODE_ENV || "production"},
    });
  }
  if (workers.queueSize >= maxQueue) throw new QueueFull("Simulation queue full");
  return workers.run(job);
}

export async function closeWorkers() {
  await workers?.destroy();
  workers = undefined;
}
