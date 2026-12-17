import {spawn, type ChildProcess} from "node:child_process";
import {once} from "node:events";
import {createServer} from "node:net";
import {setTimeout as delay} from "node:timers/promises";

export async function withServers(count: number, run: (origins: string[]) => Promise<void>) {
  if (process.env.CRICKET_DISPOSABLE !== "1" ||
    [process.env.CRICKET_DATABASE_URL, process.env.CRICKET_REDIS_URL].some((url) => !url || new URL(url).hostname !== "127.0.0.1")) {
    throw new Error("Only run against disposable loopback services with npm run test:scale or npm run test:load");
  }
  const children: ChildProcess[] = [];
  const origins: string[] = [];
  try {
    for (let i = 0; i < count; i++) {
      const probe = createServer().listen(0, "127.0.0.1");
      await once(probe, "listening");
      const address = probe.address();
      if (!address || typeof address === "string") throw new Error("No loopback port");
      probe.close();
      await once(probe, "close");
      const origin = "http://127.0.0.1:" + address.port;
      const child = spawn(process.execPath, ["scripts/start.mjs","--hostname","127.0.0.1","--port",String(address.port)], {
        env: {...process.env, NODE_ENV: "production", KEEP_ALIVE_TIMEOUT: "180000", CRICKET_WORKERS: "2"},
        stdio: ["ignore","ignore","inherit"],
      });
      children.push(child);
      for (let tries = 0; tries < 100; tries++) {
        if (child.exitCode !== null) throw new Error("App exited during startup");
        const ready = await fetch(origin + "/api/health", {signal: AbortSignal.timeout(4000)}).catch(() => null);
        if (ready?.ok) { origins.push(origin); break; }
        if (ready || tries === 99) throw new Error("App failed its readiness probe");
        await delay(100);
      }
    }
    await run(origins);
  } finally {
    await Promise.all(children.map(async (child) => {
      if (child.exitCode !== null || child.signalCode) return;
      const exited = once(child, "exit");
      child.kill("SIGTERM");
      const kill = setTimeout(() => child.kill("SIGKILL"), 5000);
      await exited;
      clearTimeout(kill);
    }));
  }
}
