import {expect, test} from "@playwright/test";
import {freeDraftLink} from "../lib/lineup-link";
import {practiceLineup} from "./lineups";
import {playersById} from "../lib/draft";

test("the reporting link opens a private in-game form with a submission receipt", async ({page}) => {
  await page.goto("/rankings");
  await page.getByRole("link", {name: "Report a name or request removal"}).click();
  await expect(page).toHaveURL(/\/about#support$/);
  await expect(page.locator("#support")).toContainText("Never send your cookie");
  await page.getByLabel("Ranked team name").fill("Example XI");
  await page.getByRole("button", {name: "Send report"}).click();
  await expect(page.locator("#support").getByRole("status")).toContainText("Sent for private review");
  await expect(page.getByRole("button", {name: "Send report"})).toHaveCount(0);
  await page.getByRole("button", {name: "Send another report"}).click();
  await expect(page.getByLabel("Ranked team name")).toHaveValue("");
});

test("the home leaderboard fits five teams on a narrow phone and refreshes at the next draw", async ({page}) => {
  await page.setViewportSize({width: 320, height: 740});
  const names = ["W".repeat(32), "The Challengers", "Super Kings", "Royals", "Riders"];
  let nextDay = false;
  await page.route("**/api/game?rankings=daily&preview=1", route => {
    const day = nextDay ? "2026-10-13" : "2026-10-12";
    const rankings = nextDay ? [] : names.map((name, i) => ({name, day, rank: i + 1, wins: 13 - i, teamRating: 90 - i}));
    return route.fulfill({json: {challenge: {day, closesAt: 86_400_000, serverTime: 1}, rankings, total: rankings.length}});
  });
  await page.goto("/");
  const board = page.getByRole("region", {name: "IPL rankings"});
  const table = board.getByRole("table");
  await expect(table.getByRole("rowheader")).toHaveCount(5);
  await expect(board.getByText(/Resets in/)).toContainText(/\d+h \d+m \d+s/);
  expect(await table.evaluate(element => element.getBoundingClientRect().right)).toBeLessThanOrEqual(320);
  nextDay = true;
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect(board.getByText("The first spot is open")).toBeVisible();
  await expect(table).toHaveCount(0);
});

test("a personal result outside the top 100 is easy to find and filters reset on the next draw", async ({page}) => {
  let day = "2026-10-12";
  await page.route("**/api/game?rankings=daily", (route) => {
    const entry = {day, wins: 7, teamRating: 80, leagueWins: 7, nrr: 0.1, stage: "League stage"};
    const rows = day === "2026-10-12" ? [
      {...entry, rank: 1, name: "First team"}, {...entry, rank: 134, name: "My late XI", mine: true},
    ] : [{...entry, rank: 1, name: "New day"}];
    return route.fulfill({json: {challenge: {day, closesAt: 86_400_000, serverTime: 1},
      rankings: rows, total: rows.length === 1 ? 1 : 134}});
  });
  await page.goto("/rankings");
  const mine = page.getByRole("button", {name: "My teams only"});
  await mine.click();
  await expect(page.getByRole("row", {name: /My late XI/})).toContainText("#134");
  await expect(page.getByText("First team")).toHaveCount(0);
  await page.getByRole("searchbox", {name: "Find a team"}).fill("late");
  day = "2026-10-13";
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect(page.getByText("New day", {exact: false})).toBeVisible();
  await expect(mine).toHaveCount(0);
  await expect(page.getByRole("searchbox", {name: "Find a team"})).toHaveValue("");
});

test("returning from the back-forward cache updates rankings without waiting for the next poll", async ({page}) => {
  let updated = false;
  await page.route("**/api/game?rankings=daily", route => {
    const day = updated ? "2026-10-13" : "2026-10-12";
    const rankings = updated ? [] : [{day, name: "Yesterday XI", rank: 1, wins: 9, teamRating: 85}];
    return route.fulfill({json: {challenge: {day, closesAt: 86_400_000, serverTime: 1}, rankings, total: rankings.length}});
  });
  await page.goto("/rankings");
  await expect(page.getByRole("rowheader")).toContainText("Yesterday XI");
  updated = true;
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent("pageshow", {persisted: true})));
  await expect(page.getByText("The first spot is open")).toBeVisible();
  await expect(page.getByRole("table")).toHaveCount(0);
});

test("the Rankings navigation link always reopens the daily board", async ({page}) => {
  await page.goto("/rankings");
  const periods = page.getByRole("group", {name: "Leaderboard period"});
  await periods.getByRole("button", {name: "All-time"}).click();
  await expect(page).toHaveURL(/\/rankings\?view=all$/);
  await page.getByRole("navigation").getByRole("link", {name: "Rankings"}).click();
  await expect(page).toHaveURL(/\/rankings$/);
  await expect(periods.getByRole("button", {name: "Daily"})).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("button", {name: "All-time"})).toHaveAttribute("aria-pressed", "false");
});

test("an open ranking follows the same XI through filtering and a rank change", async ({page}) => {
  const common = {day: "2026-10-11", wins: 10, teamRating: 90, stage: "Champion", leagueWins: 8, nrr: 0.1};
  const entry = (name: string, player: string) => ({...common, name, lineup: [{id: player, name: player}]});
  const rows = [entry("First", "A"), entry("Royals", "B"), entry("Royals", "C")];
  await page.route("**/api/game?rankings=all", route => route.fulfill({json: {
    challenge: {day: "2026-10-12", closesAt: 86_400_000, serverTime: 1},
    rankings: rows.map((row, i) => ({...row, rank: i + 1})), total: rows.length,
  }}));
  await page.goto("/rankings?view=all");
  await page.getByRole("button", {name: "View lineup for Royals"}).first().click();
  const xi = page.getByRole("list", {name: "Royals playing XI"});
  await expect(xi).toHaveText("B");
  await page.getByRole("searchbox").fill("Royals");
  await expect(xi).toHaveText("B");
  rows.unshift(entry("Royals", "D"));
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect(page.getByRole("button", {name: "View lineup for Royals"})).toHaveCount(3);
  await expect(xi).toHaveText("B");
});

test("rankings recover after an outage and a closed XI can only be faced as an opponent", async ({page}) => {
  const team = practiceLineup();
  let attempts = 0;
  const lineup = team.ids.map((id) => {
    const {name, club, year, role} = playersById.get(id)!;
    return {id, name, club, year, role, captain: team.captain === id, keeper: team.keeper === id,
      bowlingSlot: team.bowlingOrder!.indexOf(id) + 1};
  });
  await page.route("**/api/game?rankings=all", async (route) => {
    if (!attempts++) return route.fulfill({status: 503, json: {error: "Unavailable"}});
    return route.fulfill({json: {
      challenge: {day: "2026-10-12", closesAt: 86_400_000, serverTime: 1},
      total: 1, rankings: [{rank: 1, name: "Champions", day: "2026-10-11", wins: 13,
        teamRating: 92.1, stage: "Champion", leagueWins: 11, nrr: 1.21, lineup}],
    }});
  });
  await page.goto("/rankings?view=all");
  await page.getByRole("button", {name: "Retry"}).click();
  const filter = page.getByRole("searchbox", {name: "Find a team"});
  await filter.fill("zzz");
  await expect(page.getByText(/No matching team/)).toBeVisible();
  await filter.fill("champ");
  await page.getByRole("button", {name: "View lineup for Champions"}).click();
  await expect(page.getByRole("list", {name: "Champions playing XI"}).getByRole("listitem")).toHaveCount(11);
  await expect(page.getByRole("link", {name: "Face this XI"})).toHaveAttribute("href", /^\/free\?challenge=/);
  await expect(page.getByRole("link", {name:"Try this XI"})).toHaveCount(0);
  await page.getByRole("link", {name:"Face this XI"}).click();
  await expect(page.getByRole("button", {name:"Roll squad"})).toBeEnabled();
  await expect(page.getByRole("button", {name:"Play head-to-head"})).toBeDisabled();
});

test("legacy XI links are preview-only and cannot populate your team", async ({page}) => {
  const team = practiceLineup();
  await page.goto(freeDraftLink(team));
  await page.getByText("Preview batting order").click();
  await expect(page.locator(".shared-xi li")).toHaveCount(11);
  await expect(page.getByRole("button", {name:/Use this XI|Replace my XI/})).toHaveCount(0);
  await expect(page.getByRole("button", {name:"Play tournament"})).toBeDisabled();
  await page.getByRole("link", {name:"Face this XI"}).click();
  await expect(page.getByRole("button", {name:"Roll squad"})).toBeEnabled();
  await expect(page.getByRole("button", {name:"1 Open batting slot", exact:true})).toBeVisible();
});

test("invalid share links and missing pages have a way back", async ({page}) => {
  await page.goto("/free?xi=bad-link");
  await expect(page.getByRole("main").getByRole("alert")).toContainText("This XI link is invalid");
  await expect(page.getByRole("button", {name: "Use this XI"})).toHaveCount(0);
  await page.goto("/squads/not-a-season");
  await expect(page.getByRole("heading", {name: "Page not found"})).toBeVisible();
  await page.getByRole("link", {name: "Browse IPL archive"}).click();
  await expect(page).toHaveTitle(/IPL archive/);
});
