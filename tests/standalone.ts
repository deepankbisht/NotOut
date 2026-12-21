import assert from "node:assert/strict";
import {spawn} from "node:child_process";
import {once} from "node:events";
import {createServer} from "node:net";
import {setTimeout as delay} from "node:timers/promises";

export async function runServer(root: string, database: string, visit: (url: string) => Promise<void>,
  mode: "local" | "wifi" | "secure" = "local", expectReady = true) {
  const probe = createServer();
  probe.listen(0, "127.0.0.1");
  await once(probe, "listening");
  const address = probe.address();
  assert.ok(address && typeof address === "object");
  const url = "http://127.0.0.1:" + address.port;
  probe.close();
  await once(probe, "close");
  const server = spawn(process.execPath, ["server.js"], {
    cwd: root,
    env: {HOSTNAME: "127.0.0.1", PORT: String(address.port), CRICKET_DB_PATH: database,
      ...(mode === "secure" && {CRICKET_ORIGIN: url.replace("http:", "https:")}),
      ...(mode === "wifi" && {CRICKET_WIFI_ORIGIN: "http://cricket-laptop.local:3000",
        CRICKET_WIFI_SHARE: "http://192.168.1.42:3000"}),
      NEXT_TELEMETRY_DISABLED: "1", NODE_ENV: "production"},
    stdio: ["ignore", "ignore", "inherit"],
  });
  const stopped = once(server, "exit");
  try {
    for (let i = 0; i < 100; i++) {
      if (server.exitCode !== null) throw new Error("The standalone server exited before it was ready");
      const health = await fetch(url + "/api/health", {signal: AbortSignal.timeout(3000)}).catch(() => null);
      if (health) {
        assert.equal(health.status, expectReady ? 200 : 503);
        assert.deepEqual(await health.json(), {status: expectReady ? "ready" : "unavailable"});
        assert.equal(health.headers.get("cache-control"), "no-store");
        assert.equal(health.headers.get("set-cookie"), null);
        await visit(url);
        return;
      }
      await delay(100);
    }
    throw new Error("Timed out starting the standalone server");
  } finally {
    server.kill("SIGTERM");
    const timeout = setTimeout(() => server.kill("SIGKILL"), 5000);
    await stopped;
    clearTimeout(timeout);
  }
}
