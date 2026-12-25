import {expect, test} from "@playwright/test";
import {getChallenge} from "../lib/draft";
import {dailyLineup} from "./lineups";

test("returning to Daily picks up a lock from the same browser without a second submission", async ({page, context, baseURL}) => {
  const initial = page.waitForResponse(res => new URL(res.url()).pathname === "/api/game" && !new URL(res.url()).search);
  await page.goto("/daily");
  const {challenge: {day}} = await (await initial).json();
  await page.getByRole("button", {name: "Roll squad"}).click();
  const team = "Other tab XI";
  const submission = await context.request.post("/api/game", {headers: {Origin: baseURL!},
    data: {mode: "daily", day, lineup: dailyLineup(day, team)}});
  expect(submission.status()).toBe(200);
  const writes: string[] = [];
  page.on("request", request => { if (request.method() === "POST") writes.push(request.url()); });
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect(page.getByRole("heading", {name: "Today’s XI is locked"})).toBeVisible();
  await page.getByRole("button", {name: "View your result"}).click();
  await expect(page.locator(".draft-masthead")).toContainText(team);
  expect(writes).toEqual([]);
});

test("reconnecting to Daily keeps a rolled squad and dismisses the outage notice", async ({page}) => {
  await page.route("**/api/game", route => route.abort(), {times: 1});
  await page.goto("/daily");
  await expect(page.getByRole("button", {name: "Retry connection"})).toBeVisible();
  await page.getByRole("button", {name: "Roll squad"}).click();
  const squad = page.locator(".squad-title");
  const before = await squad.innerText();
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect(page.getByRole("button", {name: "Retry connection"})).toHaveCount(0);
  await expect(squad).toHaveText(before, {useInnerText: true});
  await expect(page.locator(".countdown-value").first()).toHaveText(/\d+h/);
});

for (const feed of ["Daily", "Rankings"]) test(`${feed} respects the server delay across reconnect events`, async ({page}) => {
  const daily = feed === "Daily";
  const reads: number[] = [];
  await page.route(daily ? "**/api/game" : "**/api/game?rankings=daily", route => {
    reads.push(Date.now());
    if (reads.length === 1) return route.fulfill({status: 503, headers: {"Retry-After": "2"}, body: "Busy"});
    return route.continue();
  });
  await page.goto(daily ? "/daily" : "/rankings");
  const retry = page.getByRole("button", {name: daily ? "Retry connection" : "Retry", exact: true});
  await expect(retry).toBeDisabled();
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect(retry).toHaveCount(0);
  expect(reads).toHaveLength(2);
  expect(reads[1] - reads[0]).toBeGreaterThanOrEqual(1950);
});

test("waking up after the Daily reset discards the old squad and closed draw", async ({page}) => {
  const initial = page.waitForResponse("**/api/game");
  await page.goto("/daily");
  const {challenge} = await (await initial).json();
  await page.getByRole("button", {name: "Roll squad"}).click();
  await expect(page.locator(".squad-title")).toBeVisible();
  const tomorrow = getChallenge(challenge.closesAt + 60_000);
  await page.route("**/api/game", route => route.fulfill({json: {challenge: tomorrow, result: null}}));
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect(page.getByRole("button", {name: "Roll squad"})).toBeVisible();
  await expect(page.locator(".squad-title")).toHaveCount(0);
  await expect(page.locator(".countdown-value").first()).toHaveText(/^23h 5/);
});

for (const status of [429, 503]) test(`private report ${status} keeps the form and blocks repeat sends until retry`, async ({page}) => {
  await page.goto("/about#support");
  let attempts = 0;
  await page.route("**/api/report", route => {
    attempts++;
    if (attempts === 1) return route.fulfill({status, headers: {"Retry-After": "2"}, body: "Slow down"});
    return route.continue();
  });
  const form = page.locator("#support");
  const send = form.getByRole("button", {name: "Send report"});
  await form.getByLabel("Ranked team name").fill("Reported XI");
  await send.click();
  await expect(form.getByRole("alert")).toContainText("wait");
  await expect(send).toBeDisabled({timeout: 800});
  await expect(send).toBeEnabled();
  expect(attempts).toBe(1);
  await expect(form.getByRole("alert")).toHaveCount(0);
  await expect(form.getByLabel("Ranked team name")).toHaveValue("Reported XI");
  await send.click();
  await expect(form.getByRole("status")).toContainText("Sent for private review");
  expect(attempts).toBe(2);
});
