import {execFileSync} from "node:child_process";
import {setTimeout as delay} from "node:timers/promises";
import {activate} from "./release.mjs";

const ports = [3101, 3102, 3000];
const service = (command, port) => execFileSync("/usr/bin/systemctl", [command, "cricket@" + port + ".service"], {stdio: "inherit"});
async function restart() {
  for (const port of ports) {
    service("restart", port);
    const url = "http://127.0.0.1:" + port;
    let ready = false;
    for (let attempt = 0; attempt < 15; attempt++) {
      try {
        const get = path => fetch(url + path, {redirect: "error", signal: AbortSignal.timeout(2000)});
        const response = await get("/api/health");
        if (response.ok && (await response.json()).status === "ready") {
          const check = await get(port === 3000 ? "/" : "/internal/metrics");
          if (check.ok && (await check.text()).includes(port === 3000 ? "<main" : "cricket_queue_depth")) {
            ready = true;
            break;
          }
        }
      } catch { /* Server is still starting. */ }
      await delay(500);
    }
    if (!ready) throw new Error("Readiness check failed on port " + port);
  }
}
await activate("/srv/100xcricket", process.argv[2], restart, async () => {
  for (const port of ports) service("stop", port);
});
