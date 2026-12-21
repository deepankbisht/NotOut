export function stackSettings(mode, env) {
  const preview = mode === "preview" || mode === "wifi";
  return {
    CRICKET_ORIGIN: "",
    // Keep benchmark queue sizes out of the private preview and ordinary test runs.
    ...(mode === "load" && {CRICKET_RUNS_PER_MINUTE: "12000", CRICKET_QUEUE_LIMIT: "10000"}),
    CRICKET_COMPACT_RUNS: env.CRICKET_COMPACT_RUNS ?? (preview ? "0" : "1"),
    CRICKET_DISPOSABLE: preview ? "0" : "1",
  };
}
