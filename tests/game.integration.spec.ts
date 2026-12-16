import {expect, test} from "@playwright/test";
import type {RunResult} from "../lib/simulation";
import {dailyLineup, practiceLineup} from "./lineups";

const game = "/api/game";

test("a practice submission returns scorecards for both XIs without saving a ranked result", async ({request}) => {
  const lineup = practiceLineup();
  const response = await request.post(game, {data: {mode: "practice", lineup}});
  expect(response.ok()).toBe(true);
  expect(response.headers()["cache-control"]).toBe("no-store");
  const {result}: {result: RunResult} = await response.json();
  expect(result.matches.length).toBeGreaterThanOrEqual(14);
  expect(result.lineup).toEqual(lineup);
  for (const match of result.matches) {
    expect(match.stats.map(({id}) => id)).toEqual(lineup.ids);
    expect(match.opponentStats).toHaveLength(11);
    expect(match.opponentStats?.some(({id}) => id === match.opponentKeeper)).toBe(true);
  }
  const daily = await request.get(game);
  expect((await daily.json()).result).toBeNull();
});

test("the API rejects malformed, oversized, and ineligible submissions", async ({request}) => {
  const nonJson = await request.post(game, {headers: {"Content-Type": "text/plain"},
    data: JSON.stringify({mode: "practice", lineup: practiceLineup()})});
  expect(nonJson.status()).toBe(415);
  const invalidJson = await request.post(game, {headers: {"Content-Type": "application/json"}, data: "{"});
  expect(invalidJson.status()).toBe(400);
  const oversized = await request.post(game, {data: {mode: "practice", note: "a".repeat(8_192)}});
  expect(oversized.status()).toBe(413);
  const lineup = practiceLineup();
  lineup.ids[1] = lineup.ids[0];
  const duplicate = await request.post(game, {data: {mode: "practice", lineup}});
  expect(duplicate.status()).toBe(400);
  expect((await duplicate.json()).error).toContain("appear only once");
});

test("an invalid anonymous session ID is replaced with a generated token", async ({request}) => {
  const response = await request.get(game, {headers: {cookie: `cricket_browser=${"-".repeat(36)}`}});
  expect(response.ok()).toBe(true);
  expect(response.headers()["set-cookie"]).toMatch(/cricket_browser=[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}/);
  expect((await response.json()).result).toBeNull();
});

test("submissions store only the fields the game uses", async ({request}) => {
  const lineup = practiceLineup("  Scope check  ");
  const response = await request.post(game, {data: {mode: "practice", lineup: {...lineup, note: "Local test label"}}});
  expect(response.ok()).toBe(true);
  const {result}: {result: RunResult} = await response.json();
  expect(result.lineup).toEqual({...lineup, name: "Scope check"});
});

test("overlapping daily submits produce one saved run and keep session results separate", async ({request, playwright, baseURL}) => {
  const initial = await request.get(game);
  const {challenge} = await initial.json();
  expect(initial.headers()["set-cookie"]).toMatch(/cricket_browser=.*HttpOnly.*SameSite=Lax/i);
  const day: string = challenge.day;
  const lineup = dailyLineup(day, "Check A");
  const stale = await request.post(game, {data: {mode: "daily", day: "2000-01-01", lineup}});
  expect(stale.status()).toBe(409);

  const submissions = await Promise.all(["Check A", "Check B", "Check C"].map((name) =>
    request.post(game, {data: {mode: "daily", day, lineup: {...lineup, name}}})));
  const results = await Promise.all(submissions.map(async (response) => {
    expect(response.ok()).toBe(true);
    return (await response.json()).result as RunResult;
  }));
  for (const result of results) expect(result).toEqual(results[0]);
  expect((await (await request.get(game)).json()).result).toEqual(results[0]);

  const other = await playwright.request.newContext({baseURL});
  try {
    expect((await (await other.get(game)).json()).result).toBeNull();
    const own = (await (await request.get(`${game}?rankings=daily`)).json()).rankings;
    expect(own.filter(({mine}: {mine: boolean}) => mine)).toHaveLength(1);
    const publicRows = (await (await other.get(`${game}?rankings=daily`)).json()).rankings;
    expect(publicRows.find(({name}: {name: string}) => name === results[0].name)).toMatchObject({mine: false});
    expect(publicRows.every((row: object) => !("lineup" in row))).toBe(true);
  } finally {
    await other.dispose();
  }
});
