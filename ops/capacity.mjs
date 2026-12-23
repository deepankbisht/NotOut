// Shipped with the release. Test and monitor the same profile that the services run.
export const capacity = Object.freeze({
  CRICKET_WORKERS: "2",
  CRICKET_QUEUE_LIMIT: "6000",
  CRICKET_RUNS_PER_MINUTE: "12000",
  CRICKET_COMPACT_RUNS: "1",
});

export function applyCapacity(env) {
  for (const [key, value] of Object.entries(capacity)) {
    if (env[key] !== undefined && env[key] !== value) {
      throw new Error("Remove stale " + key + " override or retest a new release profile");
    }
  }
  Object.assign(env, capacity);
}
