import {test} from "node:test";
import assert from "node:assert/strict";
import {cp, mkdtemp, readdir, rename, rm} from "node:fs/promises";
import {get} from "node:http";
import {spawnSync} from "node:child_process";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {dailyLineup} from "./lineups";
import type {RatedRun} from "../lib/simulation";
import {archiveMatchCount, archiveMatchHref, archiveSeasons, archiveTeams} from "../lib/ipl-history";
import {runServer} from "./standalone";

// Connect over loopback so this check works on CI without a local DNS responder.
function gameStatus(url: string, host: string, origin = "http://" + host) {
  return new Promise<number | undefined>((resolve, reject) => {
    get(url + "/api/game", {headers: {host, origin}, signal: AbortSignal.timeout(5000)}, response => {
      response.resume();
      resolve(response.statusCode);
    }).on("error", reject);
  });
}

async function checkPages(url: string, paths: string[]) {
  // Keep the crawl on the disposable release and bound simultaneous page renders.
  for (let start = 0; start < paths.length; start += 3) {
    await Promise.all(paths.slice(start, start + 3).map(async path => {
      assert.match(path, /^\/(?!\/)/);
      const page = await fetch(url + path, {redirect: "error", signal: AbortSignal.timeout(10_000)});
      assert.equal(page.status, 200, path);
      const body = await page.text();
      const marker = path.includes("/match/") ? "Match lineups" : path.startsWith("/squads/") ? "Season squad"
        : path.startsWith("/seasons/") ? 'id="matches"' : "<main";
      assert.ok(body.includes(marker), path);
      assert.doesNotMatch(body, /NEXT_HTTP_ERROR_FALLBACK|<title>500/, path);
    }));
  }
}

test("a detached release serves its own assets and restores a ranked run after restart", async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "notout-release-"));
  t.after(() => rm(directory, {force: true, recursive: true}));
  const root = join(directory, "app");
  const database = join(directory, "state", "game.sqlite");
  await cp(".next/standalone", root, {recursive: true, verbatimSymlinks: true});
  const files = await readdir(root, {recursive: true});
  for (const file of files) assert.doesNotMatch(file, /(^|\/)(AGENTS\.md|\.env(\..*)?|.*\.sqlite(-wal|-shm)?)$/i);
  for (const [file, message] of [["generated/api.cjs", "Configure a port"], ["ops/start.mjs", "Invalid production configuration"],
    ["ops/inbox.mjs", "Usage:"]]) {
    const result = spawnSync(process.execPath, [file, "3101"], {
      cwd: root, env: {NODE_ENV: "production"}, encoding: "utf8", timeout: 10000,
    });
    assert.equal(result.status, 1);
    assert.ok(result.stderr.includes(message), result.stderr.slice(-800));
    assert.doesNotMatch(result.stderr, /MODULE_NOT_FOUND/);
  }

  let cookie = "";
  let saved: RatedRun;
  let day = "";
  await runServer(root, database, async (url) => {
    const worker = join(root, "generated/simulation.cjs");
    await rename(worker, worker + ".disabled");
    try {
      const offline = await fetch(url + "/api/health");
      assert.equal(offline.status, 503);
      assert.equal(offline.headers.get("set-cookie"), null);
      assert.deepEqual(await offline.json(), {status: "unavailable"});
      const live = await fetch(url + "/api/live");
      assert.equal(live.status, 200);
      assert.deepEqual(await live.json(), {status: "alive"});
      assert.equal(live.headers.get("cache-control"), "no-store");
      assert.equal(live.headers.get("set-cookie"), null);
    } finally {
      await rename(worker + ".disabled", worker);
    }
    assert.equal((await fetch(url + "/api/health")).status, 200);
    assert.match(await (await fetch(url + "/robots.txt")).text(), /Disallow: \/\s*$/);
    assert.doesNotMatch(await (await fetch(url + "/sitemap.xml")).text(), /<loc>/);
    assert.match((await fetch(url + "/")).headers.get("x-robots-tag") ?? "", /noindex/);
    assert.equal(await gameStatus(url, "cricket-laptop.local:3000"), 403);
    assert.equal((await fetch(url + "/api/wifi")).status, 404);
    const html = await (await fetch(url + "/")).text();
    assert.doesNotMatch(html, /Share Wi-Fi link/);
    const asset = html.match(/src="(\/_next\/static\/[^"]+\.js)"/)?.[1];
    assert.ok(asset);
    assert.equal((await fetch(url + asset)).status, 200);
    for (const image of ["cricket-hero.webp", "cricket-stadium-1.jpg"]) {
      const response = await fetch(url + "/images/" + image);
      assert.equal(response.status, 200, image);
      assert.match(response.headers.get("content-type") ?? "", /^image\//, image);
      assert.ok((await response.arrayBuffer()).byteLength > 1000, image);
    }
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
    assert.equal(saved.name, "Anonymous");
    const named = await fetch(url + "/api/game?name=1", {
      method: "POST", headers: {cookie, "Content-Type": "application/json"},
      body: JSON.stringify({day, name:"Release XI"}),
    });
    assert.equal(named.status, 200);
    saved = (await (await fetch(url + "/api/game", {headers: {cookie}})).json()).result;
    assert.equal(saved.name, "Release XI");
  });

  await runServer(root, database, async (url) => {
    const host = "cricket-laptop.local:3000";
    const wifi = await fetch(url + "/api/wifi");
    assert.equal(wifi.status, 200);
    assert.match(wifi.headers.get("cache-control") ?? "", /no-store/);
    assert.deepEqual(await wifi.json(), {origin: "http://192.168.1.42:3000"});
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
    const robots = await (await fetch(url + "/robots.txt")).text();
    assert.ok(robots.includes("Sitemap: " + origin + "/sitemap.xml"));
    const site = await (await fetch(url + "/sitemap.xml")).text();
    const urls = Array.from(site.matchAll(/<loc>(.*?)<\/loc>/g), ([, link]) => link);
    assert.ok(urls.includes(origin + "/multiplayer"));
    assert.equal(urls.length, 9 + archiveSeasons.length + archiveTeams.size + archiveMatchCount);
    assert.equal(new Set(urls).size, urls.length);
    assert.ok(urls.every(link => link.startsWith(origin + "/") && !/\?|\/results|\/api\//.test(link)));
    await checkPages(url, [...urls.map(link => link.slice(origin.length)), "/results"]);
    const filtered = await (await fetch(url + "/seasons/2026?stage=league")).text();
    assert.ok(filtered.includes('rel="canonical" href="' + origin + '/seasons/2026"'));
    for (const route of ["/free?challenge=example", "/free?xi=example", "/results?mode=daily", "/api/live"]) {
      const res = await fetch(url + route);
      assert.match(res.headers.get("x-robots-tag") ?? "", /noindex/);
    }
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

  // Point SQLite at a directory in the disposable copy to model unavailable storage.
  await runServer(root, root, async (url) => {
    assert.equal((await fetch(url + "/api/live")).status, 200);
    assert.equal((await fetch(url + "/squads")).status, 200);
    const response = await fetch(url + "/api/game");
    assert.equal(response.status, 503);
    assert.equal(response.headers.get("set-cookie"), null);
    assert.deepEqual(await response.json(), {error: "Game data is temporarily unavailable."});
  }, "local", false);
});
