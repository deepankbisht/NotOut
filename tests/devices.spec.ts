import {expect, test, type Page} from "@playwright/test";
import {dailyLineup} from "./lineups";
import {draftFriendXI} from "./friend-draft";
import {archiveMatchHref, archiveSeasons} from "../lib/ipl-history";

test("every home mode opens in the chosen theme and switching keeps the XI", async ({page}, info) => {
  const theme = info.project.name.endsWith("-pavilion") ? "pavilion" : "night";
  const other = theme === "night" ? "pavilion" : "night";
  const html = page.locator("html");
  await page.goto("/");
  const modes = page.getByRole("region", {name: "Game modes"});
  for (const target of ["/play", "/daily", "/free?invite=1", "/multiplayer", "/free"]) {
    await expect(html).toHaveAttribute("data-theme", theme);
    await modes.locator(`a[href="${target}"]`).click();
    await expect(page).toHaveURL(target);
    await expect(page.getByRole("heading", {level: 1})).toBeVisible();
    await expect(html).toHaveAttribute("data-theme", theme);
    if (target !== "/free") await page.getByRole("link", {name: "NotOut home"}).click();
  }
  await page.getByRole("button", {name: "Quick fill"}).click();
  const pitch = page.getByRole("group", {name: "Playing XI batting order"});
  await expect(pitch.getByRole("listitem")).toHaveCount(11);
  const lineup = await pitch.innerText();
  await page.getByRole("button", {name: /^Switch to (Light|Dark) mode$/}).click();
  await expect(html).toHaveAttribute("data-theme", other);
  await expect(pitch).toHaveText(lineup, {useInnerText: true});
  await page.reload();
  await expect(html).toHaveAttribute("data-theme", other);
  await expect(page.getByRole("button", {name: "1 Open batting slot", exact: true})).toBeVisible();
});

test("openers can be picked in reverse order and swapped on the batting card", async ({page}) => {
  // These two seasons recorded only No. 1 for Watson and only No. 2 for Gill.
  await page.route("**/api/game?draw=practice", route => route.fulfill({json: {seed: "6"}}));
  await page.goto("/free");
  const roll = page.getByRole("button", {name: "Roll squad"});
  await roll.click();
  const watson = page.getByRole("row").filter({hasText: "Shane Watson"});
  await expect(watson.getByText("Eligible at 1, 2, 8–11", {exact: true})).toHaveAttribute("title", "Batted at 1");
  await watson.getByRole("button", {name: "Select Shane Watson"}).click();
  await expect(page.getByRole("button", {name: "Place Shane Watson at No. 1", exact: true})).toBeEnabled();
  await page.getByRole("button", {name: "Place Shane Watson at No. 2", exact: true}).click();
  await roll.click();
  await page.getByRole("button", {name: "Select Shubman Gill"}).click();
  await page.getByRole("button", {name: "Place Shubman Gill at No. 1", exact: true}).click();
  const order = page.getByRole("list", {name: "Batting order", exact: true});
  await order.getByRole("button", {name: /^1 Shubman Gill/}).click();
  await order.getByRole("button", {name: /^2 Shane Watson/}).click();
  await expect(order.getByRole("listitem").first()).toContainText("Shane Watson");
  await expect(order.getByRole("listitem").nth(1)).toContainText("Shubman Gill");
});

test("top 100 naming is optional and stays dismissed after reloading", async ({page, isMobile},info) => {
  if (isMobile) await page.setViewportSize({width:320,height:740});
  const {challenge:{day}} = await (await page.request.get("/api/game")).json();
  const locked = await page.request.post("/api/game", {data:{day,mode:"daily",lineup:dailyLineup(day,"Private")}});
  expect(locked.status()).toBe(200);
  await page.goto("/daily");
  const view = page.getByRole("button", {name: "View your result"});
  await expect(view).toBeVisible();
  await expect(page.getByLabel("Team name")).toHaveCount(0);
  await view.click();
  const prompt = page.getByRole("dialog", {name: "What would you like to name your team?"});
  await expect(prompt).toBeVisible();
  await expect(prompt.getByRole("button", {name: "Stay anonymous"})).toBeInViewport({ratio:1});
  expect(await prompt.evaluate(d => d.scrollWidth-d.clientWidth)).toBeLessThanOrEqual(1);
  await page.screenshot({path:info.outputPath("team-name.png")});
  await prompt.getByLabel("Team name").fill("Do not publish");
  const saved = page.waitForResponse("**/api/game?name=1");
  if (isMobile) await prompt.getByRole("button", {name:"Stay anonymous"}).tap();
  else await page.keyboard.press("Escape");
  expect((await saved).status()).toBe(200);
  await expect(prompt).toHaveCount(0);
  await page.goto("/daily");
  await view.click();
  await expect(page.getByRole("link", {name: /Daily rank #/})).toBeVisible();
  await expect(prompt).toHaveCount(0);
  await expect(page.locator(".draft-masthead")).toContainText("Anonymous");
  await expect(page.locator("main")).not.toContainText("Do not publish");
});

test("private reports fit the viewport and preserve removal details on a failed send", async ({page}) => {
  await page.goto("/about#support");
  const section = page.locator("#support");
  await section.getByRole("combobox", {name: "Request", exact: true}).selectOption("remove");
  const name = section.getByLabel("Ranked team name");
  await name.fill("Private XI");
  await section.getByLabel("Leaderboard").selectOption("all");
  const send = section.getByRole("button", {name: "Send report"});
  await page.route("**/api/report", route => route.abort(), {times: 1});
  await send.click();
  await expect(section.getByRole("alert")).toContainText("safely retry");
  await expect(name).toHaveValue("Private XI");
  await expect(section.getByRole("combobox", {name: "Request", exact: true})).toHaveValue("remove");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await send.click();
  await expect(section.getByRole("status")).toContainText("Sent for private review");
  expect(page.url()).not.toContain("Private");
});

test("archive filters find head-to-head playoffs and survive reopening the season", async ({page}) => {
  await page.goto("/seasons/2008#matches");
  const matches = page.locator("#matches");
  const rows = matches.getByRole("listitem");
  await expect(rows).toHaveCount(58);
  await matches.getByLabel("Match stage").selectOption("playoffs");
  await expect(rows).toHaveCount(3);
  await matches.getByLabel("Filter by team").selectOption("rr-2008");
  await expect(rows).toHaveCount(2);
  await matches.getByLabel("Filter by opponent").selectOption("csk-2008");
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText("Final");
  await page.reload();
  await expect(rows).toHaveCount(1);
  await rows.getByRole("link").click();
  await expect(page.getByRole("region", {name: "Match summary"})).toContainText("Rajasthan Royals");
  await page.goBack();
  await expect(rows).toHaveCount(1);
  await matches.getByLabel("Filter by opponent").selectOption("kxip-2008");
  await expect(matches.getByText(/No matches/)).toBeVisible();
  await matches.getByRole("button", {name: "Clear filters"}).click();
  await expect(rows).toHaveCount(58);
  await expect(page).toHaveURL(/\/seasons\/2008#matches$/);
  await page.goto("/seasons/2026?team=bad&opponent=bad&stage=bad#matches");
  await expect(rows).toHaveCount(74);
  // The next filter can change before the router has transitioned to the previous URL.
  await matches.locator("select").evaluateAll((selects) => {
    for (const [i, value] of ["rcb-2026", "gt-2026", "playoffs"].entries()) {
      (selects[i] as HTMLSelectElement).value = value;
      selects[i].dispatchEvent(new Event("change", {bubbles: true}));
    }
  });
  await expect(rows).toHaveCount(2);
  await matches.getByRole("button", {name: "Clear filters"}).click();
  await expect(rows).toHaveCount(74);
  await matches.getByLabel("Match stage").selectOption("playoffs");
  await expect(rows).toHaveCount(4);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(page.viewportSize()!.width);
});

async function checkTables(page: Page, selector: string) {
  await page.evaluate(() => document.fonts.ready);
  const widths = await page.locator(selector).evaluateAll((tables) =>
    tables.map((table) => table.scrollWidth - table.parentElement!.clientWidth));
  expect(widths.length).toBeGreaterThan(0);
  expect(Math.max(...widths), "All scorecard figures should fit the panel").toBeLessThanOrEqual(1);
}

test("phone and laptop users can set an XI and read all four innings tables", async ({page, isMobile}) => {
  // Plain HTTP on other devices usually has no clipboard API.
  await page.addInitScript(() => Object.defineProperty(navigator, "clipboard", {value: undefined}));
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (entry) => {
    if (entry.type() === "error" && /content.security.policy|blocked by CSP|policy violation/i.test(entry.text())) {
      errors.push(entry.text());
    }
  });
  await page.goto("/free");
  const quickFill = page.getByRole("button", {name: "Quick fill"});
  if (isMobile) await quickFill.tap();
  else await quickFill.click();
  const captain = page.getByRole("button", {name: /^Appoint .+ captain$/}).first();
  if (isMobile) await captain.tap();
  else await captain.click();
  const play = page.getByRole("button", {name: "Play tournament"});
  await expect(play).toBeEnabled();
  await expect(play).toBeInViewport({ratio: 1, timeout: 1800});
  await expect(page.getByLabel("Team name")).toHaveCount(0);
  if (isMobile) await play.tap();
  else await play.click();
  const live = page.getByRole("region", {name: "Match in progress"});
  await live.getByRole("button", {name: "Pause"}).click();
  await expect(live.getByText("Yet to bat").first()).toBeVisible();
  await live.getByRole("button", {name: "Skip to score"}).click();
  const current = page.getByRole("region", {name: "Current match scorecard"});
  await expect(current.getByRole("table")).toHaveCount(4);
  await checkTables(page, ".match-innings-tables table");
  if (isMobile) {
    for (const width of [320, 360, 412, 480, 844]) {
      await page.setViewportSize({width, height: width === 844 ? 390 : 800});
      await checkTables(page, ".match-innings-tables table");
    }
  }
  await page.getByRole("button", {name: "Show all results"}).click();
  await page.getByText("Tournament stats", {exact: true}).click();
  await checkTables(page, ".tournament-stats table");
  await page.getByText("Compare runs by over").click();
  await expect(page.getByRole("slider", {name: "Compare at over"})).toBeVisible();
  if (isMobile) {
    await page.setViewportSize({width: 320, height: 740});
    await checkTables(page, ".tournament-stats table");
    await page.getByRole("button", {name: "Bowling", exact: true}).click();
    await checkTables(page, ".tournament-stats table");
    await page.getByRole("button", {name: "Fielding", exact: true}).click();
    await checkTables(page, ".tournament-stats table");
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBe(0);
  await expect(page.getByRole("button", {name: "Download team card"})).toBeVisible();
  await page.getByRole("button", {name: "Team card", exact: true}).click();
  if (isMobile) {
    await page.setViewportSize({width: 481, height: 740});
    const body = page.locator(".team-card-body");
    expect.soft(await body.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  }
  await page.getByRole("button", {name: "Copy XI link"}).click();
  const link = page.getByLabel("Playing XI link", {exact: true});
  await expect(link).toBeVisible();
  const shared = new URL(await link.inputValue());
  expect(shared.origin).toBe(new URL(page.url()).origin);
  expect(shared.pathname).toBe("/free");
  await page.getByRole("button", {name: "Copy result", exact: true}).click();
  await expect(page.getByLabel("Tournament result", {exact: true})).toHaveValue(/^NotOut · Your XI/);
  const result = await page.getByLabel("Tournament result", {exact: true}).inputValue();
  expect(result.match(/\(C\)/g)).toHaveLength(1);
  expect(result.match(/\(WK\)/g)).toHaveLength(1);
  await expect(link).toHaveCount(0);
  await page.getByRole("button", {name: "Replay", exact: true}).click();
  await expect(live).toBeVisible();
  expect(errors).toEqual([]);
});

test("scorecard and roster columns stay inside narrow screens", async ({page}) => {
  const season = archiveSeasons[0];
  const match = season.matches.find((m) => season.final === m.id)!;
  await page.setViewportSize({width: 320, height: 720});
  await page.goto(archiveMatchHref(season.year, match));
  await checkTables(page, ".archive-innings-tables table");
  await page.goto("/free");
  await page.getByRole("button", {name:"Roll squad"}).click();
  const pick = page.getByRole("button", {name: /^Select /, disabled:false}).first();
  await expect(pick).toBeVisible();
  await checkTables(page, ".draft-table");
  const box = await pick.boundingBox();
  expect(box!.height).toBeGreaterThanOrEqual(40);
});

test("archive records fit a small phone and squad ratings stay beside their player", async ({page}) => {
  await page.setViewportSize({width: 320, height: 740});
  await page.goto("/seasons/2026#teams");
  await checkTables(page, ".archive-record");
  await page.goto("/squads/mi-2020");
  const table = page.getByRole("region", {name: "Season squad"});
  await expect(table).toHaveAttribute("tabindex", "0");
  await table.focus();
  await expect(table).toBeFocused();
  const player = table.getByRole("rowheader").first();
  const left = (await player.boundingBox())!.x;
  await table.evaluate(el => { el.scrollLeft = el.scrollWidth; });
  await expect(table.getByRole("columnheader", {name: "Rating"})).toBeInViewport();
  expect(Math.abs((await player.boundingBox())!.x - left)).toBeLessThan(2);
});

test("restarting a rolled draft cancels a pending swap", async ({page}) => {
  await page.goto("/free");
  const fill = page.getByRole("button", {name: "Quick fill"});
  await fill.click();
  const order = page.getByRole("list", {name: "Batting order"});
  const first = order.locator(".order-player").first();
  await first.click();
  await expect(first).toHaveAttribute("aria-pressed", "true");
  await expect(order.getByRole("button", {name: /^Remove /})).toHaveCount(0);
  await page.getByRole("button", {name: "Restart XI"}).click();
  await fill.click();
  await expect(first).toHaveAttribute("aria-pressed", "false");
});

test("a friend can scout a shared XI, counter its bowling plan and play one T20", async ({page}) => {
  test.setTimeout(120000);
  await page.goto("/free?invite=1&squad=mi-2020");
  await draftFriendXI(page,true);
  await page.getByRole("button", {name: /^Appoint .+ captain$/}).first().click();
  await page.getByRole("button", {name: "Bowling order", exact: true}).click();
  await page.getByRole("button", {name: "Powerplay", exact: true}).click();
  await expect(page.getByText("Overs 1, 3, 5, 19", {exact: true})).toBeVisible();
  await expect(page.getByLabel("Team name")).toHaveCount(0);
  await page.getByRole("button", {name: "Challenge a friend"}).click();
  const url = await page.getByLabel("Challenge link", {exact: true}).inputValue();
  expect(url).not.toContain("Private");
  expect(url).toContain("powerplay");
  await page.goto(url);
  await page.getByText("Scout the XI").click();
  await expect(page.getByRole("region", {name: "Challenge opponent"}).getByRole("listitem")).toHaveCount(11);
  await expect(page.getByRole("region", {name: "Challenge opponent"}).getByText(/Bowler [1-5]$/)).toHaveCount(5);
  await draftFriendXI(page);
  await page.getByRole("button", {name: /^Appoint .+ captain$/}).last().click();
  await page.getByRole("button", {name: "Bowling order", exact: true}).click();
  await page.getByRole("button", {name: "Death overs", exact: true}).click();
  await page.getByRole("button", {name: "Play head-to-head"}).click();
  const live = page.getByRole("region", {name: "Match in progress"});
  await expect(live.getByText(/^Bowling \S/)).toBeVisible();
  await expect(live.locator(".match-conditions")).toContainText("pitch");
  await expect(live.locator(".match-conditions")).toContainText("won the toss");
  await page.getByRole("button", {name: "Ultra fast"}).click();
  const current = page.getByRole("region", {name: "Current match scorecard"});
  await expect(current.getByRole("table", {name: / · (Batting|Bowling)$/})).toHaveCount(4);
  await expect(page.getByText("League standings")).toHaveCount(0);
  await expect(page.getByText(/Death overs vs Challenger XI · Powerplay/)).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBe(0);
  await page.getByRole("link", {name: "Set up rematch"}).click();
  await expect(page.getByRole("button", {name: "Play head-to-head"})).toBeEnabled();
  await page.getByRole("button", {name: "Leave challenge"}).click();
  await expect(page.getByRole("button", {name: "Quick fill"})).toBeEnabled();
  await expect(page.getByRole("combobox", {name: "Franchise and season"})).toHaveCount(0);
  await expect(page.getByRole("button",{name:"Roll squad"})).toBeEnabled();
});

test("formation counts can be edited on phones and Quick fill respects a zero-bowler target", async ({page}) => {
  await page.goto("/free");
  const button = (name: string) => page.getByRole("button", {name, exact: true});
  await button("Set formation").click();
  const dialog = page.getByRole("dialog", {name: "Set your formation"});
  await expect(dialog).toBeVisible();
  await expect(button("Decrease wicketkeepers")).toBeDisabled();
  await button("Bat deep").click();
  await button("Decrease bowlers").click();
  await button("Decrease all-rounders").click();
  await button("Increase batters").click();
  await button("Increase wicketkeepers").click();
  await expect(button("Apply formation")).toBeDisabled();
  await expect(dialog).toContainText("Reserve slots 8–11");
  await button("All-round").click();
  await button("Decrease bowlers").click();
  await expect(button("Apply formation")).toBeDisabled();
  await expect(dialog).toContainText("Add 1 place");
  await button("Decrease bowlers").click();
  await button("Decrease bowlers").click();
  await button("Increase all-rounders").click();
  await button("Increase all-rounders").click();
  await button("Increase wicketkeepers").click();
  await expect(button("Apply formation")).toBeEnabled();
  expect(await dialog.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  await button("Apply formation").click();
  await expect(page.getByRole("group", {name: "Formation progress"})).toContainText("BOWL 0/0");
  await button("Roll squad").click();
  await button("BOWL").click();
  await expect(page.getByRole("button", {name:/^Select /, disabled:false})).toHaveCount(0);
  await expect(page.getByRole("searchbox")).toHaveCount(0);
  await button("Edit formation").click();
  await button("Use flexible XI").click();
  await expect(button("Set formation")).toBeVisible();
  await button("Set formation").click();
  await button("All-round").click();
  for (let i=0; i<3; i++) await button("Decrease bowlers").click();
  await button("Increase all-rounders").click();
  await button("Increase all-rounders").click();
  await button("Increase wicketkeepers").click();
  await button("Apply formation").click();
  await button("Quick fill").click();
  const strength = page.getByRole("group", {name: "XI strength"});
  for (const value of ["BAT · 3/3", "WK · 2/2", "AR · 6/6", "BOWL · 0/0"]) await expect(strength).toContainText(value);
  await page.getByRole("button", {name: /^Appoint .+ captain$/}).first().click();
  await expect(button("Play tournament")).toBeEnabled();
  await expect(page.getByRole("list", {name: "Batting order"}).getByRole("button", {name: /^Remove /})).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
});
