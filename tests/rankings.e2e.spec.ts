import {expect, test} from "@playwright/test";
import {practiceLineup} from "./lineups";
import {playersById} from "../lib/draft";

test("rankings recover after an outage and a closed XI can be tried in Free Draft", async ({page}) => {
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
  await page.getByRole("link", {name: "Try this XI"}).click();
  await expect(page.getByRole("button", {name: "Play tournament"})).toBeDisabled();
  await page.getByRole("button", {name: "Use this XI"}).click();
  await expect(page.getByRole("button", {name: "Play tournament"})).toBeEnabled();
  await expect(page.getByRole("button", {name: "Appoint " + lineup[0].name + " captain"})).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", {name: "Bowling order", exact: true}).click();
  const bowlers = page.getByRole("list", {name: "Bowling order"}).getByRole("listitem");
  await expect(bowlers.first()).toContainText(playersById.get(team.bowlingOrder![0])!.name);
  await expect(page).toHaveURL(/\/free$/);
  await page.reload();
  await expect(page.getByRole("button", {name: "Batting slot 1, empty"})).toBeVisible();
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
