export function stackSettings(mode, env) {
  const preview = mode === "preview" || mode === "wifi";
  return {
    CRICKET_ORIGIN: "",
    CRICKET_COMPACT_RUNS: env.CRICKET_COMPACT_RUNS ?? (preview ? "0" : "1"),
    CRICKET_DISPOSABLE: preview ? "0" : "1",
  };
}
