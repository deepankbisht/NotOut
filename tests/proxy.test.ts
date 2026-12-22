import {strict as assert} from "node:assert";
import {execFileSync, spawn} from "node:child_process";
import {mkdtempSync, readFileSync, rmSync, writeFileSync} from "node:fs";
import {request} from "node:https";
import {createServer} from "node:net";
import {once} from "node:events";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {test} from "node:test";
import {setTimeout as delay} from "node:timers/promises";
import {withServers} from "../scripts/local-servers";
import {dailyLineup} from "./lineups";

async function port() {
  const server = createServer().listen(0, "127.0.0.1");
  await once(server, "listening");
  const bound = server.address();
  assert.ok(bound && typeof bound === "object");
  server.close();
  await once(server, "close");
  return bound.port;
}

test("local HTTPS edge serves the release and game, protects cookies and denies private routes", async t => {
  const path = mkdtempSync(join(tmpdir(), "cricket-tls-"));
  const [http, https] = await Promise.all([port(), port()]);
  const origin = "https://127.0.0.1:" + https;
  process.env.CRICKET_ORIGIN = origin;
  process.env.CRICKET_SUPPORT = "https://support.example/contact";
  t.after(() => rmSync(path, {recursive: true, force: true}));
  execFileSync("openssl", ["req","-x509","-newkey","rsa:2048","-nodes","-days","1","-subj","/CN=127.0.0.1",
    "-addext","subjectAltName=IP:127.0.0.1,DNS:other.example","-keyout","key.pem","-out","cert.pem"], {cwd: path, stdio: "pipe"});
  const ca = readFileSync(join(path, "cert.pem"));
  function call(route: string, headers: Record<string, string> = {}, data?: string) {
    return new Promise<{status: number; headers: import("node:http").IncomingHttpHeaders; body: string}>((resolve, reject) => {
      const req = request(origin + route, {ca, agent: false, signal: AbortSignal.timeout(8000),
        method: data ? "POST" : "GET", headers: {...headers, ...(data && {"Content-Type":"application/json"})}}, res => {
        let body = "";
        res.setEncoding("utf8").on("data", text => body += text).on("error", reject)
          .on("end", () => resolve({status: res.statusCode!, headers: res.headers, body}));
      });
      req.on("error", reject);
      req.end(data);
    });
  }

  await withServers(1, async ([web]) => withServers(2, async game => {
    const template = readFileSync("ops/nginx.conf", "utf8")
      .replaceAll("cricket.example", "127.0.0.1")
      .replace("listen 80;", "listen 127.0.0.1:" + http + ";")
      .replace("listen 443 ssl;", "listen 127.0.0.1:" + https + " ssl;")
      .replace("https://127.0.0.1$request_uri", origin + "$request_uri")
      .replace("/etc/100xcricket/fullchain.pem", path + "/cert.pem").replace("/etc/100xcricket/privkey.pem", path + "/key.pem")
      .replace("127.0.0.1:3000", new URL(web).host)
      .replace("127.0.0.1:3101", new URL(game[0]).host).replace("127.0.0.1:3102", new URL(game[1]).host);
    const config = "daemon off; pid nginx.pid; error_log stderr; events {} http { client_body_temp_path body; proxy_temp_path proxy; " +
      "fastcgi_temp_path fastcgi; scgi_temp_path scgi; uwsgi_temp_path uwsgi; access_log off; " + template + " }";
    writeFileSync(join(path, "test.conf"), config);
    const child = spawn("nginx", ["-e","stderr","-p",path + "/","-c","test.conf"], {stdio: "inherit"});
    const closed = once(child, "exit");
    try {
      const clear = "http://127.0.0.1:" + http + "/daily";
      const redirect = await retry(() => fetch(clear, {redirect: "manual"}));
      assert.equal(redirect.status, 308);
      assert.equal(redirect.headers.get("location"), origin + "/daily");
      const page = await call("/about");
      assert.equal(page.status, 200);
      assert.equal(page.headers["strict-transport-security"], "max-age=31536000");
      assert.equal((await call("/about", {host: "other.example"})).status, 421);
      assert.match(page.body, /https:\/\/support.example\/contact/);
      assert.match(String(page.headers["content-security-policy"]), /nonce-/);
      assert.match(String(page.headers["cache-control"]), /no-store/);
      assert.equal((await call("/internal/metrics")).status, 404);
      assert.equal((await call("/api/game", {origin: "https://different.example"})).status, 403);
      assert.equal((await call("/api/game", {}, "x".repeat(8193))).status, 413);
      const initial = await call("/api/game");
      const session = initial.headers["set-cookie"]![0];
      assert.match(session, /^__Host-cricket_browser=/);
      for (const flag of ["; secure", "; httponly", "; samesite=lax", "; path=/"]) {
        assert.ok(session.toLowerCase().includes(flag), "Missing cookie flag " + flag);
      }
      assert.ok(!session.toLowerCase().includes("domain="));
      const cookie = session.split(";")[0];
      const day = JSON.parse(initial.body).challenge.day;
      const locked = await call("/api/game", {cookie, origin}, JSON.stringify({mode: "daily", day, lineup: dailyLineup(day, "Proxy XI")}));
      assert.equal(locked.status, 200);
      assert.equal(JSON.parse(locked.body).result.name, "Proxy XI");
      const restored = await call("/api/game", {cookie});
      assert.deepEqual(JSON.parse(restored.body).result, JSON.parse(locked.body).result);
      // Exercise the included per-client limit without sending a burst of real simulations.
      const limited = await Promise.all(Array.from({length: 48}, () => call("/api/game?rankings=daily&preview=1")));
      assert.ok(limited.some(r => r.status === 429));
      assert.ok(limited.every(r => r.status === 200 || r.status === 429));
    } finally {
      child.kill("SIGTERM");
      await closed;
    }
  }, "api"));
});

async function retry<T>(work: () => Promise<T>) {
  for (let i = 0; i < 30; i++) {
    try {return await work();} catch {await delay(100);}
  }
  return work();
}
