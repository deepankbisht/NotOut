import {expect, test} from "@playwright/test";
import {dailyLineup} from "./lineups";

test("128 concurrent users can finish and retrieve separate daily tournaments", async ({baseURL}) => {
  const url = new URL("/api/game", baseURL);
  const boardUrl = new URL("/api/game?rankings=daily", baseURL);
  const before = await fetch(boardUrl, {signal: AbortSignal.timeout(30_000)});
  expect(before.ok).toBe(true);
  const {total: initialCount} = await before.json();
  const sessions = 128;
  const startedAt = performance.now();
  const results = await Promise.all(Array.from({length: sessions}, async (_, index) => {
    const timer = performance.now();
    const name = `Load XI ${String(index).padStart(3, "0")}`;
    const initial = await fetch(url, {signal: AbortSignal.timeout(30_000)});
    expect(initial.ok).toBe(true);
    const cookie = initial.headers.get("set-cookie")?.split(";", 1)[0];
    expect(cookie).toMatch(/^cricket_browser=/);
    const {challenge, result: previous} = await initial.json();
    expect(previous).toBeNull();
    const day: string = challenge.day;
    return {name, day, cookie: cookie!, timer};
  }));
  expect(new Set(results.map(({cookie}) => cookie)).size).toBe(sessions);
  const lineup = dailyLineup(results[0].day, results[0].name);

  const durations = await Promise.all(results.map(async ({name, day, cookie, timer}) => {
    const submitted = await fetch(url, {
      method: "POST", headers: {cookie, "Content-Type": "application/json"},
      body: JSON.stringify({mode: "daily", day, lineup: {...lineup, name}}),
      signal: AbortSignal.timeout(30_000),
    });
    expect(submitted.ok).toBe(true);
    expect((await submitted.json()).result.name).toBe("Anonymous");
    const readback = await fetch(url, {headers: {cookie}, signal: AbortSignal.timeout(30_000)});
    expect(readback.ok).toBe(true);
    expect((await readback.json()).result.name).toBe("Anonymous");
    return performance.now() - timer;
  }));

  // These sessions share one score and therefore qualify together, even
  // when an exact tie crosses the display cutoff. Exercise simultaneous naming.
  await Promise.all(results.map(async ({name, day, cookie}) => {
    const response = await fetch(new URL("/api/game?name=1", baseURL), {
      method:"POST", headers: {cookie, "Content-Type":"application/json"},
      body:JSON.stringify({day,name}), signal:AbortSignal.timeout(30_000),
    });
    expect(response.status).toBe(200);
    expect((await response.json()).name).toBe(name);
    const restored = await fetch(url, {headers:{cookie}});
    expect((await restored.json()).result.name).toBe(name);
  }));

  const board = await fetch(boardUrl, {signal: AbortSignal.timeout(30_000)});
  expect(board.ok).toBe(true);
  const {rankings, total} = await board.json();
  // Browser tests can submit the same display name from separate sessions.
  expect(total).toBe(initialCount + sessions);
  expect(rankings).toHaveLength(100);
  const names = new Set(results.map(({name}) => name));
  const batch = rankings.filter(({name}: {name: string}) => names.has(name));
  expect(batch.length).toBeGreaterThanOrEqual(100 - initialCount);
  expect(new Set(batch.map(({name}: {name: string}) => name)).size).toBe(batch.length);
  const outside = results.find(({name}) => !rankings.some((row: {name: string}) => row.name === name))!;
  const personal = await fetch(new URL("/api/game?rankings=daily", baseURL), {headers: {cookie: outside.cookie}});
  const {rankings: withMine} = await personal.json();
  expect(withMine.slice(0, 100)).toEqual(rankings);
  expect(withMine.slice(100)).toEqual([expect.objectContaining({mine: true, name: outside.name})]);
  expect(withMine[100]).not.toHaveProperty("lineup");
  durations.sort((a, b) => a - b);
  const p95 = Math.round(durations[Math.ceil(.95 * durations.length) - 1]);
  console.log(`${sessions} sessions completed in ${Math.round(performance.now() - startedAt)} ms. Session p95 ${p95} ms.`);
});
