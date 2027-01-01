import {strict as assert} from "node:assert";
import {execFileSync, spawn} from "node:child_process";
import {mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync} from "node:fs";
import {request} from "node:https";
import {createServer} from "node:net";
import {once} from "node:events";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {test} from "node:test";
import {setTimeout as delay} from "node:timers/promises";
import {zstdDecompressSync} from "node:zlib";
import {Client} from "pg";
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
        const chunks: Buffer[] = [];
        res.on("data", chunk => chunks.push(chunk)).on("error", reject).on("end", () => {
          const bytes = Buffer.concat(chunks);
          const body = (res.headers["content-encoding"] === "zstd" ? zstdDecompressSync(bytes) : bytes).toString();
          resolve({status: res.statusCode!, headers: res.headers, body});
        });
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
      .replace("/etc/notout/fullchain.pem", path + "/cert.pem").replace("/etc/notout/privkey.pem", path + "/key.pem")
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
      assert.equal((await call("/api/rooms?code=invalid")).status, 400);
      assert.equal((await call("/api/rooms?code=ABCDEFG", {origin: "https://different.example"})).status, 403);
      assert.equal((await call("/api/game", {origin: "https://different.example"})).status, 403);
      assert.equal((await call("/api/game", {}, "x".repeat(8193))).status, 413);
      // A stale backup should fail the health monitor even if every game process is ready.
      const stamp = join(path, "last-success");
      writeFileSync(stamp, "");
      const monitor = () => execFileSync(process.execPath, ["ops/monitor.mjs"], {
        encoding: "utf8", stdio: "pipe", env: {NODE_ENV: "production", NODE_EXTRA_CA_CERTS: join(path, "cert.pem"),
          CRICKET_ORIGIN: origin, STATE_DIRECTORY: path, CRICKET_BACKUP_STAMP: stamp},
      });
      monitor();
      utimesSync(stamp, 0, 0);
      assert.throws(monitor, /backup-overdue/);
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
      assert.equal(JSON.parse(locked.body).result.name, "Anonymous");
      const restored = await call("/api/game", {cookie});
      assert.deepEqual(JSON.parse(restored.body).result, JSON.parse(locked.body).result);
      const published = await call("/api/game?name=1", {cookie, origin}, JSON.stringify({day, name:"Proxy XI"}));
      assert.equal(published.status, 200);
      assert.equal(JSON.parse(published.body).name, "Proxy XI");
      const report = JSON.stringify({kind: "remove", board: "daily", day, team: "Proxy XI"});
      assert.equal((await call("/api/report", {cookie, origin}, report)).status, 202);
      assert.equal((await call("/api/report", {cookie, origin}, report)).status, 202);
      assert.equal((await call("/api/report")).status, 405);
      assert.equal((await call("/api/report", {origin: "https://other.example"}, report)).status, 403);
      assert.equal((await call("/api/inbox")).status, 404);
      const runtime = new Client({connectionString: process.env.CRICKET_DATABASE_URL});
      await runtime.connect();
      try {
        assert.equal((await runtime.query("SELECT current_user")).rows[0].current_user, "cricket_runtime");
        for (const permission of ["SELECT", "DELETE", "UPDATE"]) {
          const allowed = await runtime.query("SELECT has_table_privilege('cricket.reports', $1) AS granted", [permission]);
          assert.equal(allowed.rows[0].granted, false);
        }
        await assert.rejects(runtime.query("SELECT * FROM cricket.reports LIMIT 1"), {code: "42501"});
      } finally { await runtime.end(); }
      // Keep each wave within the real per-IP quota. All clients share a single loopback IP.
      for (let wave = 0; wave < 3; wave++) {
        await delay(2200);
        await Promise.all(Array.from({length: 5}, async (_, i) => {
          const [daily, start] = await Promise.all([call("/daily"), call("/api/game")]);
          assert.equal(daily.status, 200);
          assert.equal(start.status, 200);
          const headers = {"accept-encoding": i % 2 ? "gzip, br, zstd" : "zstd;q=0", cookie: start.headers["set-cookie"]![0].split(";")[0], origin};
          const name = "HTTPS XI " + wave + "-" + i;
          const lineup = dailyLineup(day, name, wave * 5 + i);
          const play = await call("/api/game", headers, JSON.stringify({mode: "daily", day, lineup}));
          assert.equal(play.status, 200);
          assert.equal(play.headers["content-encoding"], i % 2 ? "zstd" : undefined);
          const [reopen, rank] = await Promise.all([call("/api/game", headers), call("/api/game?rankings=all", headers)]);
          assert.equal(reopen.status, 200);
          assert.equal(rank.status, 200);
          assert.equal(JSON.parse(reopen.body).result.name, "Anonymous");
          assert.deepEqual(JSON.parse(reopen.body).result, JSON.parse(play.body).result);
          assert.equal(JSON.parse(rank.body).rankings.find((row: {mine: boolean}) => row.mine).name, "Anonymous");
        }));
      }
      // Exercise the included per-client limit without sending a burst of real simulations.
      const limited = await Promise.all(Array.from({length: 48}, () => call("/api/game?rankings=daily&preview=1")));
      const rejection = limited.find(r => r.status === 429);
      assert.ok(rejection);
      assert.equal(rejection.headers["retry-after"], "3");
      assert.equal(rejection.headers["cache-control"], "no-store");
      assert.match(JSON.parse(rejection.body).error, /Too many requests/);
      assert.ok(limited.every(r => r.status === 200 || r.status === 429));
    } finally {
      child.kill("SIGTERM");
      await closed;
    }
  }, "production"), "production-web");
});

async function retry<T>(work: () => Promise<T>) {
  for (let i = 0; i < 30; i++) {
    try {return await work();} catch {await delay(100);}
  }
  return work();
}
