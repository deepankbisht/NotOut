import {availableParallelism} from "node:os";
import {join} from "node:path";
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
  return async function enter<T>(work: () => Promise<T>): Promise<T> {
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
  };
}

export const withCapacity = admission(24, setting(process.env.CRICKET_QUEUE_LIMIT, 512, 20_000));

type Submission = {json: string; wait?: never} | {wait: number; json?: never};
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

function setting(value: string | undefined, fallback: number, upper: number) {
  if (!value) return fallback;
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1 || n > upper) throw new Error("Invalid worker setting");
  return n;
}

export async function runTournament(job: Job) {
  const maxQueue = setting(process.env.CRICKET_QUEUE_LIMIT, 512, 20_000);
  if (!workers) {
    const maxThreads = setting(process.env.CRICKET_WORKERS, Math.max(1, Math.min(4, availableParallelism() - 1)), 32);
    workers = new Piscina<Job, StoredRun>({
      filename: join(/* turbopackIgnore: true */ process.cwd(), "generated/simulation.cjs"),
      name: "simulate", maxQueue, minThreads: 1, maxThreads, idleTimeout: 60_000,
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
