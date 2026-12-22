const loopback = host => ["localhost", "127.0.0.1", "[::1]"].includes(host);

export function checkConfig(env) {
  const site = URL.parse(env.CRICKET_ORIGIN);
  const db = URL.parse(env.CRICKET_DATABASE_URL);
  const cache = URL.parse(env.CRICKET_REDIS_URL);
  if (!site || site.protocol !== "https:" || site.origin !== env.CRICKET_ORIGIN ||
      !/^[a-zA-Z0-9_-]{1,48}$/.test(env.CRICKET_NAMESPACE ?? "") ||
      !db?.hostname || !["postgres:", "postgresql:"].includes(db.protocol) || db.pathname.length < 2 ||
      [...db.searchParams.keys()].some(key => key !== "sslmode") ||
      (db.search || !loopback(db.hostname)) && db.search !== "?sslmode=verify-full" ||
      !cache?.hostname || cache.search ||
      !(cache.protocol === "rediss:" || cache.protocol === "redis:" && loopback(cache.hostname)) ||
      env.NODE_TLS_REJECT_UNAUTHORIZED === "0" || env.PGSSLMODE === "disable" ||
      env.CRICKET_DISPOSABLE === "1" || env.CRICKET_DB_PATH || env.CRICKET_WIFI_ORIGIN || env.CRICKET_WIFI_SHARE) {
    throw new Error("Invalid production configuration. Check origin, storage, TLS and namespace.");
  }
}

function samples(text) {
  const values = new Map();
  for (const line of text.split("\n")) {
    if (!line || line.startsWith("#")) continue;
    const [name, value] = line.split(" ");
    if (!Number.isFinite(Number(value)) || Number(value) < 0) throw new Error("Invalid counter");
    values.set(name, Number(value));
  }
  if (!values.has("cricket_queue_depth")) throw new Error("Missing queue depth");
  return values;
}

// Compare one interval at a time. Counters start again at zero after a restart.
export function warnings(before, after, capacity) {
  const current = samples(after);
  const previous = before ? samples(before) : new Map();
  const alerts = [];
  const increase = key => {
    const value = current.get(key) ?? 0;
    const last = previous.get(key) ?? 0;
    return value >= last ? value - last : value;
  };
  if (!Number.isSafeInteger(capacity) || capacity < 1) throw new Error("Invalid queue limit");
  if (current.get("cricket_queue_depth") >= capacity * 0.75) alerts.push("queue");
  if (current.get("cricket_postgres_waiting") > 0) alerts.push("postgres-waiting");
  let errors = 0, limited = 0, requests = 0;
  for (const key of current.keys()) {
    if (!key.startsWith("cricket_requests_total{")) continue;
    const count = increase(key);
    requests += count;
    if (/status="5\d\d"/.test(key)) errors += count;
    if (key.includes('status="429"')) limited += count;
  }
  if (errors > 0 && errors >= requests * 0.01) alerts.push("server-errors");
  if (limited > 0 && limited >= requests * 0.05) alerts.push("rate-limited");
  for (const method of ["POST", "GET"]) {
    const name = "cricket_request_duration_seconds";
    const label = 'method="' + method + '"';
    const bound = method === "POST" ? 20 : 2;
    const total = increase(name + "_count{" + label + "}");
    const fast = increase(name + "_bucket{" + label + ',le="' + bound + '"}');
    if (total && total - fast > total * 0.05) alerts.push("slow-" + method);
  }
  return alerts;
}
