import {readFile} from "node:fs/promises";
import {expect, test} from "@playwright/test";
import type {RatedRun} from "../lib/simulation";

test("Ultra fast finishes a full tournament with the chosen rotation, then replays and resets", async ({page}) => {
  await page.goto("/free");
  await page.getByRole("button", {name: "Quick fill"}).click();
  await page.getByRole("button", {name: /^Appoint .+ captain$/}).first().click();
  await page.getByRole("button", {name: "Bowling order", exact: true}).click();
  const bowlers = page.getByRole("list", {name: "Bowling order"}).getByRole("button", {name: /^\d+ .+(Overs|Reserve)/});
  const first = await bowlers.first().locator("strong").innerText();
  await bowlers.first().dragTo(bowlers.nth(1));
  await expect(bowlers.nth(1).locator("strong")).toHaveText(first);
  const response = page.waitForResponse("**/api/game");
  await page.getByRole("button", {name: "Play tournament"}).click();
  const {result}: {result: RatedRun} = await (await response).json();
  const live = page.getByRole("region", {name: "Match in progress"});
  await live.getByRole("button", {name: "Pause"}).click();
  await expect(live.locator(".match-conditions")).toContainText(result.matches[0].conditions!.venue);
  await expect(live).toContainText("Partnership");
  await page.getByRole("button", {name: "Ultra fast"}).click();
  await page.getByRole("button", {name: "Automatic"}).click();
  await live.getByRole("button", {name: "Resume"}).click();
  await expect(page.getByText(`${result.matches.length} matches completed`)).toBeVisible({timeout: 45_000});
  const last = result.matches.at(-1)!;
  const current = page.getByRole("region", {name: "Current match scorecard"});
  await expect(current.locator(".match-conditions")).toContainText(last.conditions!.venue);
  await current.locator(".match-factors > summary").click();
  await expect(current.locator(".match-factors li")).toHaveCount(2);
  await expect(current).toContainText(last.opponent);
  await expect(current).toContainText(`${last.ours.runs}/${last.ours.wickets}`);
  await expect(current).toContainText(`${last.theirs.runs}/${last.theirs.wickets}`);
  await expect(current.getByRole("table", {name: / · (Batting|Bowling)$/})).toHaveCount(4);
  const previous = page.getByRole("region", {name: "Previous matches"});
  await expect(previous.getByRole("listitem")).toHaveCount(result.matches.length - 1);
  await expect(previous.getByRole("table")).toHaveCount(0);
  await expect(previous.getByRole("button")).toHaveCount(0);
  const [report] = await Promise.all([
    page.waitForEvent("download"), current.getByRole("button", {name: "Download scorecard"}).click(),
  ]);
  expect(report.suggestedFilename()).toBe(`notout-match-${result.matches.length}.txt`);
  const text = await readFile(await report.path(), "utf8");
  expect(text).toContain(`${last.opponent} · Bowling`);
  expect(text).toContain(last.conditions!.venue);
  for (const p of [...last.stats, ...last.opponentStats!]) expect(text).toContain(p.name);
  await page.getByText("Tournament stats", {exact: true}).click();
  const battingStats = page.getByRole("table", {name: "Tournament batting"});
  await expect(battingStats.locator("tbody tr")).toHaveCount(11);
  const topRuns = Math.max(...result.lineup.ids.map((id) =>
    result.matches.reduce((sum, m) => sum + m.stats.find((p) => p.id === id)!.runs, 0)));
  await expect(battingStats.locator("tbody tr").first().locator("td").nth(1)).toHaveText(String(topRuns));
  await page.getByRole("button", {name: "Bowling", exact: true}).click();
  await expect(page.getByRole("table", {name: "Tournament bowling"}).locator("tbody tr")).toHaveCount(5);
  await page.getByRole("button", {name: "Fielding", exact: true}).click();
  await expect(page.getByRole("table", {name: "Tournament fielding"}).locator("tbody tr")).toHaveCount(11);
  await page.getByText("League standings").click();
  await expect(page.getByRole("row", {name: /My IPL XI/})).toContainText("14");
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", {name: "Download team card"}).click(),
  ]);
  expect(download.suggestedFilename()).toBe("notout-xi.png");
  const png = await readFile(await download.path());
  expect(png.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1080, 1350]);
  await page.getByRole("button", {name: "Team card", exact: true}).click();
  await expect(page.getByRole("heading", {name: "Bowling rotation"})).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(page.viewportSize()!.width);
  await page.getByRole("button", {name: "Replay", exact: true}).click();
  await expect(live).toContainText("League match 1");
  await expect(previous).toHaveCount(0);
  await expect(page.getByText("Tournament stats", {exact: true})).toHaveCount(0);
  await page.getByRole("button", {name: "Show all results"}).click();
  await page.getByRole("button", {name: "Play again"}).click();
  await expect(page.getByRole("button", {name: "1 Open batting slot", exact: true})).toBeVisible();
});

test("the live match transitions to both scorecards and older matches keep only results", async ({page}) => {
  await page.goto("/free");
  await page.getByRole("button", {name: "Quick fill"}).click();
  await page.getByRole("button", {name: /^Appoint .+ captain$/}).first().click();
  await page.getByRole("button", {name: "Play tournament"}).click();

  const live = page.getByRole("region", {name: "Match in progress"});
  const current = page.getByRole("region", {name: "Current match scorecard"});
  const previous = page.getByRole("region", {name: "Previous matches"});
  await expect(live).toContainText("League match 1");
  await expect(current).toHaveCount(0);
  await expect(live.getByRole("list", {name: "Last six deliveries"}).getByRole("listitem")).toHaveCount(6);
  await expect(live).toContainText("Run rate");
  await live.getByRole("button", {name: "Pause"}).click();
  for (const name of ["Slow", "Fast", "Ultra fast", "Normal"]) {
    const button = page.getByRole("group", {name: "Speed"}).getByRole("button", {name, exact: true});
    await button.click();
    await expect(button).toHaveAttribute("aria-pressed", "true");
  }
  const progress = page.locator(".qualification-strip");
  await expect(progress).toContainText("Need 8 wins from 14 matches");
  await live.getByRole("button", {name: "Skip to score"}).click();
  await expect(current).toContainText("League match 1");
  await current.getByText("Compare runs by over").click();
  const slider = current.getByRole("slider", {name: "Compare at over"});
  await slider.press("Home");
  await expect(slider).toHaveAttribute("aria-valuetext", /Over 1\. My IPL XI/);
  const batting = current.getByRole("table", {name: / · Batting$/});
  const bowling = current.getByRole("table", {name: / · Bowling$/});
  await expect(batting).toHaveCount(2);
  await expect(bowling).toHaveCount(2);
  for (let index = 0; index < 2; index++) {
    await expect(batting.nth(index).locator("tbody tr")).toHaveCount(11);
    await expect(bowling.nth(index).locator("tbody tr")).toHaveCount(5);
  }

  await page.getByRole("button", {name: "Play match 2", exact: true}).click();
  await expect(live).toContainText("League match 2");
  await expect(current).toHaveCount(0);
  await expect(slider).toHaveCount(0);
  await expect(previous.getByRole("listitem")).toHaveCount(1);
  await expect(previous.getByRole("listitem")).toContainText(/Won|Lost|Tied/);
  const firstWin = (await previous.getByRole("listitem").textContent())?.includes("Won");
  await expect(progress).toContainText(`Need ${firstWin ? 7 : 8} wins from 13 matches`);
  await expect(previous.getByRole("table")).toHaveCount(0);
  await live.getByRole("button", {name: "Skip to score"}).click();
  await expect(current).toContainText("League match 2");
  await expect(batting).toHaveCount(2);
  await expect(bowling).toHaveCount(2);
  await expect(previous.getByRole("listitem")).toHaveCount(1);
});

test("moving between pages keeps the current delivery, playback controls and completed scorecard", async ({page}) => {
  let submissions = 0;
  page.on("request", (request) => {
    if (request.method() === "POST" && request.url().endsWith("/api/game")) submissions++;
  });
  await page.goto("/free");
  await page.getByRole("button", {name: "Quick fill"}).click();
  await page.getByRole("button", {name: /^Appoint .+ captain$/}).first().click();
  await page.getByRole("button", {name: "Play tournament"}).click();
  const live = page.getByRole("region", {name: "Match in progress"});
  await live.getByRole("button", {name: "Skip to score"}).click();
  await page.getByRole("button", {name: "Play match 2", exact: true}).click();
  await page.getByRole("button", {name: "Slow", exact: true}).click();
  await expect(live.getByRole("list", {name: "Last six deliveries"})).toBeVisible();
  await live.getByRole("button", {name: "Pause"}).click();
  const snapshot = await live.innerText();
  await page.getByRole("link", {name: "How to play"}).click();
  await expect(page.getByRole("heading", {name: "How to play"})).toBeVisible();
  await page.goBack();
  await expect(live).toContainText("League match 2");
  await expect(live.getByRole("button", {name: "Resume", exact: true})).toBeVisible();
  expect(await live.innerText()).toBe(snapshot);
  await expect(page.getByRole("button", {name: "Slow", exact: true})).toHaveAttribute("aria-pressed", "true");
  await live.getByRole("button", {name: "Skip to score"}).click();
  await page.getByRole("link", {name: "Draft room"}).click();
  await page.getByRole("link", {name: "Resume tournament"}).click();
  await expect(page.getByRole("region", {name: "Current match scorecard"})).toContainText("League match 2");
  await expect(page.getByRole("button", {name: "Play match 3", exact: true})).toBeVisible();
  await page.getByRole("button", {name: "Show all results"}).click();
  await page.getByRole("link", {name: "Draft room"}).click();
  await page.getByRole("link", {name: "View last scorecard"}).click();
  await expect(page.getByRole("button", {name: "Replay", exact: true})).toBeVisible();
  expect(submissions).toBe(1);
  await page.getByRole("button", {name: "Play again"}).click();
  await expect(page.getByRole("button", {name: "Quick fill"})).toBeVisible();
  await expect(page.getByRole("link", {name: "View last scorecard"})).toHaveCount(0);
});

test("the IPL archive exposes both endpoint seasons and opens an archived squad in Free Draft", async ({page}) => {
  await page.goto("/squads/dec-2008");
  await expect(page.getByRole("heading", {name: "Deccan Chargers", exact: true})).toBeVisible();
  await page.getByRole("link", {name: "Draft from this squad"}).click();
  await expect(page.getByRole("table", {name: "Deccan Chargers 2008 player roster"})).toBeVisible();
  const selector = page.getByRole("combobox", {name: "Franchise and season"});
  await selector.selectOption("rr-2026");
  await expect(page.getByRole("table", {name: "Rajasthan Royals 2026 player roster"})).toBeVisible();
});

test("a 2008 Season XI can be challenged by 2026 without leaking a league result", async ({page}) => {
  await page.goto("/seasons/2008");
  await page.getByRole("link", {name: "Season XI", exact: true}).click();
  const team = page.getByRole("region", {name: "2008 Season XI"});
  await expect(team.getByRole("listitem")).toHaveCount(11);
  await team.getByRole("link", {name: "Face the 2008 XI"}).click();
  await expect(page.getByRole("heading", {name: "IPL 2008 XI"})).toBeVisible();
  await page.getByLabel("Or play with a Season XI").selectOption("2026");
  await page.getByRole("button", {name: "Use 2026 XI"}).click();
  const pending = page.waitForResponse(resp => resp.url().endsWith("/api/game") && resp.request().method() === "POST");
  await page.getByRole("button", {name: "Play head-to-head"}).click();
  const {result}: {result: RatedRun} = await (await pending).json();
  expect(result.matches).toHaveLength(1);
  expect(result.rival?.ids.every(id => id.includes("-2008-"))).toBe(true);
  expect(result.lineup.ids.every(id => id.includes("-2026-"))).toBe(true);
  await page.getByRole("button", {name: "Skip to score"}).click();
  await expect(page.getByRole("table", {name: "IPL 2008 XI · Batting"})).toBeVisible();
  await expect(page.getByRole("table", {name: "IPL 2026 XI · Bowling"})).toBeVisible();
});
