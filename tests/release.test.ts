import {test} from "node:test";
import assert from "node:assert/strict";
import {spawn} from "node:child_process";
import {once} from "node:events";
import {cp, mkdtemp, readdir, rm} from "node:fs/promises";
import {get} from "node:http";
import {createServer} from "node:net";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {setTimeout as delay} from "node:timers/promises";
import {dailyLineup} from "./lineups";
import type {RatedRun} from "../lib/simulation";
import {archiveMatchHref, archiveSeasons} from "../lib/ipl-history";

async function runServer(root: string, database: string, visit: (url: string) => Promise<void>,
  mode: "local" | "wifi" | "secure" = "local") {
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
        assert.equal(health.status, 200);
        assert.deepEqual(await health.json(), {status: "ready"});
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

// Connect over loopback so this check works on CI without a local DNS responder.
function gameStatus(url: string, host: string, origin = "http://" + host) {
  return new Promise<number | undefined>((resolve, reject) => {
    get(url + "/api/game", {headers: {host, origin}, signal: AbortSignal.timeout(5000)}, response => {
      response.resume();
      resolve(response.statusCode);
    }).on("error", reject);
  });
}

test("a detached release serves its own assets and restores a ranked run after restart", async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "100xcricket-release-"));
  t.after(() => rm(directory, {force: true, recursive: true}));
  const root = join(directory, "app");
  const database = join(directory, "state", "game.sqlite");
  await cp(".next/standalone", root, {recursive: true, verbatimSymlinks: true});
  const files = await readdir(root, {recursive: true});
  for (const file of files) assert.doesNotMatch(file, /(^|\/)(AGENTS\.md|\.env(\..*)?|.*\.sqlite(-wal|-shm)?)$/i);

  let cookie = "";
  let saved: RatedRun;
  let day = "";
  await runServer(root, database, async (url) => {
    assert.equal(await gameStatus(url, "cricket-laptop.local:3000"), 403);
    const html = await (await fetch(url + "/")).text();
    assert.doesNotMatch(html, /Share Wi-Fi link/);
    const asset = html.match(/src="(\/_next\/static\/[^"]+\.js)"/)?.[1];
    assert.ok(asset);
    assert.equal((await fetch(url + asset)).status, 200);
    const season = archiveSeasons.at(-1)!;
    const match = season.matches.find((entry) => entry.id === season.final)!;
    const archive = await fetch(url + archiveMatchHref(season.year, match));
    assert.equal(archive.status, 200);
    assert.match(await archive.text(), /Match lineups/);

    const initial = await fetch(url + "/api/game");
    cookie = initial.headers.get("set-cookie")!.split(";")[0];
    day = (await initial.json()).challenge.day;
    const response = await fetch(url + "/api/game", {
      method: "POST", headers: {cookie, "Content-Type": "application/json"},
      body: JSON.stringify({mode: "daily", day, lineup: dailyLineup(day, "Release XI")}),
    });
    assert.equal(response.status, 200);
    saved = (await response.json()).result;
    assert.equal(saved.name, "Release XI");
  });

  await runServer(root, database, async (url) => {
    const host = "cricket-laptop.local:3000";
    const home = await (await fetch(url + "/")).text();
    assert.match(home, /Share Wi-Fi link/);
    assert.ok(home.includes("http://192.168.1.42:3000"));
    assert.equal(await gameStatus(url, host), 200);
    assert.equal(await gameStatus(url, "other.local:3000"), 403);
    assert.equal(await gameStatus(url, host, "http://other.local:3000"), 403);
    const board = await (await fetch(url + "/api/game?rankings=all", {headers: {cookie}})).json();
    assert.equal(board.total, 1);
    assert.equal(board.rankings[0].name, "Release XI");
    assert.equal(board.rankings[0].mine, true);
    const restored = await (await fetch(url + "/api/game", {headers: {cookie}})).json();
    if (restored.challenge.day === day) assert.deepEqual(restored.result, saved);
    else assert.equal(restored.result, null);
  }, "wifi");

  // Model TLS termination at a reverse proxy while the app receives HTTP over loopback.
  await runServer(root, database, async (url) => {
    const origin = url.replace("http:", "https:");
    const path = url + "/api/game";
    const initial = await fetch(path, {headers: {origin, cookie}});
    assert.equal(initial.status, 200);
    assert.equal((await initial.json()).result, null);
    const setCookie = initial.headers.get("set-cookie")!;
    assert.match(setCookie, /^__Host-cricket_browser=/);
    assert.match(setCookie, /; Secure/i);
    assert.match(setCookie, /; HttpOnly/i);
    assert.match(setCookie, /; Path=\//);
    assert.match(setCookie, /; SameSite=Lax/i);
    assert.doesNotMatch(setCookie, /; Domain=/i);
    const secure = setCookie.split(";")[0];
    const existing = await fetch(path, {headers: {origin, cookie: secure}});
    assert.equal(existing.headers.has("set-cookie"), false);
    const wrongOrigin = await fetch(path, {headers: {origin: url, cookie: secure}});
    assert.equal(wrongOrigin.status, 403);
    assert.equal(wrongOrigin.headers.has("set-cookie"), false);
  }, "secure");
});
