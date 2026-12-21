import {availableParallelism} from "node:os";
import {join} from "node:path";

export const workerPath = join(/* turbopackIgnore: true */ process.cwd(), "generated/simulation.cjs");

function positive(value: string | undefined, fallback: number, upper: number) {
  if (value === undefined || value === "") return fallback;
  const n = Number(value);
  if (!Number.isSafeInteger(n) || n < 1 || n > upper) throw new Error("Invalid simulation settings");
  return n;
}

export function simulationSettings(env: Record<string, string | undefined> = process.env) {
  return {
    threads: positive(env.CRICKET_WORKERS, Math.max(1, Math.min(4, availableParallelism() - 1)), 32),
    queue: positive(env.CRICKET_QUEUE_LIMIT, 512, 20_000),
    limit: positive(env.CRICKET_RUNS_PER_MINUTE, 1000, Number.MAX_SAFE_INTEGER),
  };
}
