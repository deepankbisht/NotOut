import {expect, test, type Page} from "@playwright/test";

const pick = (page: Page, name: string) => page.getByRole("button", {name: `Select ${name}`, exact: true});
const slot = (page: Page, name: string, position: number) =>
  page.getByRole("button", {name: `Place ${name} at No. ${position}`, exact: true});

test("Solo blind draft hides season clues and persists until restart", async ({page}) => {
  await page.goto("/play");
  await page.getByRole("button", {name: "Blind draft"}).click();
  await page.getByRole("button", {name: "Roll squad"}).click();
  const roster = page.getByRole("table", {name: /player roster/});
  await expect(roster.getByRole("columnheader", {name: /Rating|Runs|Wkts/})).toHaveCount(0);
  await expect(roster.getByLabel(/Season rating/)).toHaveCount(0);
  await roster.getByRole("button", {name: /^Select /, disabled: false}).first().click();
  await page.getByRole("group", {name: /Available batting slots/}).getByRole("button").first().click();
  await expect(page.getByText("Ratings hidden until results")).toBeVisible();
  await expect(page.getByRole("button", {name: /undo/i})).toHaveCount(0);
  await page.getByRole("button", {name: "Roll squad"}).click();
  await expect(roster).toBeVisible();
  await expect(roster.getByRole("columnheader", {name: "Rating"})).toHaveCount(0);
  await page.getByRole("button", {name: "Restart XI"}).click();
  await expect(page.getByRole("button", {name: "Classic"})).toBeEnabled();
});

test("Free Draft searches past seasons, protects eligibility and previews strength", async ({page}) => {
  await page.goto("/free");
  const search = page.getByRole("searchbox", {name: "Search all IPL players"});
  await search.fill("Kohli 2016");
  await page.getByRole("button", {name: /Virat Kohli · RCB 2016/}).click();
  await slot(page, "Virat Kohli", 1).click();
  const strength = page.getByRole("group", {name: "XI strength"});
  await expect(strength).toContainText("BAT");
  await expect(strength).toContainText(/\d+\.\d/);
  await page.getByRole("checkbox", {name: "Eligible only"}).check();
  await expect(page.getByRole("table").getByRole("button", {disabled: true})).toHaveCount(0);
  await search.fill("Virat Kohli");
  await expect(page.getByRole("button", {name: /Virat Kohli · RCB 2017/})).toBeDisabled();
});

test("Warner's 516-run season has the same rating in the archive and Free Draft", async ({page}) => {
  await page.goto("/squads/dc-2023");
  const row = page.getByRole("row").filter({hasText: "David Warner"});
  await expect(row.getByRole("cell", {name: "516", exact: true})).toBeVisible();
  const rating = row.getByRole("cell").last();
  await expect(rating).toHaveText("86");
  await expect(rating).toHaveAttribute("title", /Season performance 88 · Season impact 80/);
  await page.goto("/free");
  await page.getByRole("searchbox", {name: "Search all IPL players"}).fill("Warner 2023");
  await expect(page.getByRole("button", {name: /David Warner · DC 2023/}).locator("strong")).toHaveText("86");
});

test("the archive and Free Draft agree on the rating limit for a short season", async ({page}) => {
  await page.goto("/squads/csk-2024");
  const row = page.getByRole("row").filter({hasText: "Matheesha Pathirana"});
  await expect(row.getByRole("cell").last()).toHaveText("89");
  await expect(row.getByRole("cell").last()).toHaveAttribute("title", /capped at 89/i);
  await page.goto("/free");
  await page.getByRole("searchbox", {name: "Search all IPL players"}).fill("Pathirana 2024");
  await expect(page.getByRole("button", {name: /Matheesha Pathirana · CSK 2024/})).toContainText("89");
  await page.goto("/how-to-play");
  const limits = page.getByLabel("Minimum matches for each rating");
  await expect(limits).toContainText(/90\+\s*7 matches/);
  await expect(limits).toContainText(/95\+\s*12 matches/);
});

test("a batting slot filters a mobile roster and only offers placement at that number", async ({page}) => {
  await page.setViewportSize({width: 360, height: 780});
  await page.goto("/free");
  await page.getByRole("button", {name: /Review XI/}).click();
  await page.getByRole("button", {name: "Find players for No. 2", exact: true}).click();
  const position = page.getByRole("combobox", {name: "Filter by batting slot"});
  await expect(position).toBeInViewport();
  await expect(position).toHaveValue("2");
  await expect(pick(page, "Suryakumar Yadav")).toHaveCount(0);
  await pick(page, "Rohit Sharma").click();
  await expect(slot(page, "Rohit Sharma", 1)).toHaveCount(0);
  await slot(page, "Rohit Sharma", 2).click();
  await expect(position).toHaveValue("0");
  await expect(page.getByRole("list", {name: "Batting order"}).getByRole("listitem").nth(1)).toContainText("Rohit Sharma");
});

test("Free Draft counts visible eligible picks and finds a player by franchise name", async ({page}) => {
  await page.setViewportSize({width: 360, height: 780});
  await page.goto("/free");
  const position = page.getByRole("combobox", {name: "Filter by batting slot"});
  await position.selectOption("11");
  await page.getByRole("button", {name: "BAT", exact: true}).click();
  await expect(page.getByText(/No eligible players match this filter at No. 11/)).toBeVisible();
  await expect(page.locator(".eligibility-bar")).toContainText("0 available");
  await page.getByRole("button", {name: "Clear filters"}).click();
  const choices = page.getByRole("table").getByRole("button", {name: /^Select /, disabled: false});
  await expect(position).toHaveValue("0");
  await expect(page.locator(".eligibility-bar")).toContainText(`${await choices.count()} available`);
  await page.getByRole("searchbox", {name: "Search all IPL players"}).fill("Rohit Mumbai Indians 2020");
  await page.getByRole("button", {name: /Rohit Sharma · MI 2020/}).click();
  await slot(page, "Rohit Sharma", 1).click();
  await expect(page.getByRole("list", {name: "Batting order"}).getByRole("listitem").first()).toContainText("Rohit Sharma");
});

test("Free Draft keeps a chosen batting slot across searches and squad changes", async ({page}) => {
  await page.goto("/free");
  const position = page.getByRole("combobox", {name: "Filter by batting slot"});
  await position.selectOption("2");
  const search = page.getByRole("searchbox", {name: "Search all IPL players"});
  await search.fill("Kohli 2016");
  await page.getByRole("button", {name: /Virat Kohli · RCB 2016/}).click();
  await expect(position).toHaveValue("2");
  await expect(slot(page, "Virat Kohli", 1)).toHaveCount(0);
  await slot(page, "Virat Kohli", 2).click();
  await expect(position).toHaveValue("0");
  await position.selectOption("11");
  await page.getByRole("combobox", {name: "Franchise and season"}).selectOption("mi-2020");
  await expect(position).toHaveValue("11");
  await search.fill("Kohli 2016");
  await expect(page.getByText(/No matching players/)).toBeVisible();
  await search.press("Escape");
  await page.getByRole("button", {name: /Suggest players for No. 11/}).click();
  const suggestions = page.locator(".player-hits button");
  await expect(suggestions).toHaveCount(6);
  await suggestions.first().click();
  const place = page.getByRole("group", {name: /Available batting slots/}).getByRole("button");
  await expect(place).toHaveCount(1);
  await expect(place).toHaveAccessibleName(/at No. 11$/);
  await place.click();
});

test("the pitch offers exactly the legal batting positions and a placed player can move", async ({page}) => {
  await page.goto("/free");
  await pick(page, "Rohit Sharma").click();
  const pitch = page.getByLabel("Playing XI batting order");
  const targets = pitch.getByRole("button", {disabled: false});
  await expect(targets).toHaveCount(2);
  await targets.first().click();
  const playerName = pitch.getByText("Rohit Sharma", {exact: true});
  await expect(playerName).toBeVisible();
  expect(await playerName.evaluate((label) => label.scrollHeight - label.clientHeight)).toBeLessThanOrEqual(1);
  const order = page.getByRole("list", {name: "Batting order", exact: true});
  await order.getByRole("button", {name: /^1 Rohit Sharma/}).click();
  await order.getByRole("button", {name: "2 Open batting slot", exact: true}).click();
  await expect(order.getByRole("listitem").nth(1)).toContainText("Rohit Sharma");
  await pick(page, "Quinton de Kock").click();
  await expect(targets).toHaveCount(1);
  await targets.click();
  await expect(order.getByRole("listitem").first()).toContainText("Quinton de Kock");
  await order.getByRole("button", {name: /^1 Quinton de Kock/}).click();
  await order.getByRole("button", {name: "3 Open batting slot", exact: true}).click();
  await expect(page.getByRole("complementary").getByRole("status")).toContainText("did not bat at No. 3");
});

test("Restart XI clears the current search, suggestions and open-slot filter", async ({page}) => {
  await page.goto("/free");
  await pick(page, "Rohit Sharma").click();
  await slot(page, "Rohit Sharma", 1).click();
  await page.getByLabel("Filter by batting slot").selectOption("2");
  const search = page.getByRole("searchbox", {name: "Search all IPL players"});
  await search.fill("Kohli 2016");
  await expect(page.locator(".player-hits")).toBeVisible();
  await page.getByRole("button", {name: "Restart XI"}).click();
  await expect(search).toHaveValue("");
  await expect(page.locator(".player-hits")).toHaveCount(0);
  await expect(page.getByLabel("Filter by batting slot")).toHaveValue("0");
  await expect(pick(page, "Rohit Sharma")).toBeEnabled();
});

test("returning to Free Draft keeps the last squad and XI until refresh", async ({page}) => {
  await page.goto("/free");
  const selector = page.getByRole("combobox", {name: "Franchise and season"});
  await pick(page, "Rohit Sharma").click();
  await slot(page, "Rohit Sharma", 1).click();
  await selector.selectOption("rr-2026");
  await page.getByRole("link", {name: "NotOut home"}).click();
  await page.getByRole("link", {name: /Free Draft Pick/}).click();
  await expect(page.getByRole("button", {name: "Appoint Rohit Sharma captain"})).toBeVisible();
  await expect(selector).toHaveValue("rr-2026");
  await page.reload();
  await expect(page.getByRole("button", {name: "1 Open batting slot", exact: true})).toBeVisible();
});

test("leaving a pending simulation does not redirect away from the new page", async ({page}) => {
  await page.goto("/free");
  await page.getByRole("button", {name: "Quick fill"}).click();
  await page.getByRole("button", {name: /^Appoint .+ captain$/}).first().click();
  let release!: () => void;
  const wait = new Promise<void>((resolve) => { release = resolve; });
  await page.route("**/api/game", async (route) => {
    const response = await route.fetch();
    await wait;
    await route.fulfill({response});
  });
  const request = page.waitForRequest("**/api/game");
  await page.getByRole("button", {name: "Play tournament"}).click();
  const submitted = await request;
  try {
    await expect(page.getByRole("status").filter({hasText: "Simulating your tournament"})).toBeVisible();
    await page.getByRole("link", {name: "How to play"}).click();
    await expect(page.getByRole("heading", {name: "How to play"})).toBeVisible();
  } finally {
    release();
    // Navigation can cancel the browser request while route.fetch() is still running.
    await page.unrouteAll({behavior: "wait"});
  }
  await submitted.response();
  await page.waitForLoadState("networkidle");
  await expect(page).toHaveURL(/\/how-to-play$/);
});

async function draftXI(page: Page, rerollFirst = false) {
  const roll = page.getByRole("button", {name: "Roll squad"});
  const reroll = page.getByRole("button", {name: "Re-roll", exact: true});
  for (let index = 0; index < 11; index++) {
    await roll.click();
    if (rerollFirst && !index) {
      await reroll.click();
      await expect(page.getByText("2 re-rolls left")).toBeVisible();
    }
    const eligible = page.getByRole("table").getByRole("button", {name: /^Select /, disabled: false});
    await expect(eligible.first()).toBeVisible();
    await eligible.first().click();
    const places = page.getByRole("group", {name: /Available batting slots/});
    await places.getByRole("button").first().click();
    if (!index) {
      await expect(page.getByRole("heading", {name: "Pick 2 of 11"})).toBeVisible();
      await expect(page.getByRole("button", {name: /undo/i})).toHaveCount(0);
    }
  }
  await expect(page.getByRole("heading", {name: "Draft complete"})).toBeVisible();
  await expect(page.getByRole("button", {name: /undo/i})).toHaveCount(0);
  const play = page.getByRole("button", {name: "Play tournament"});
  await expect(play).toBeDisabled();
  await page.getByRole("button", {name: /^Appoint .+ captain$/}).first().click();
  return play;
}

test("a complete Solo draft plays through Ultra fast with the same conditions on the scorecard", async ({page}) => {
  await page.goto("/play");
  const play = await draftXI(page, true);
  const response = page.waitForResponse("**/api/game");
  await play.click();
  const {result} = await (await response).json();
  const live = page.getByRole("region", {name: "Match in progress"});
  await live.getByRole("button", {name: "Pause"}).click();
  await expect(live).toContainText(result.matches[0].conditions.venue);
  await expect(live).toContainText("won the toss");
  await page.getByRole("button", {name: "Ultra fast"}).click();
  await page.getByRole("button", {name: "Automatic"}).click();
  await live.getByRole("button", {name: "Resume"}).click();
  await expect(page.getByText(`${result.matches.length} matches completed`)).toBeVisible({timeout: 45_000});
  const current = page.getByRole("region", {name: "Current match scorecard"});
  const last = result.matches.at(-1);
  await expect(current).toContainText(last.conditions.venue);
  await current.locator(".match-factors > summary").click();
  await expect(current.locator(".match-factors")).toContainText("fewer than 2 points");
  await expect(current.locator(".match-factors li").nth(last.battingFirst==="ours" ? 0 : 1)).toContainText(
    `${last.ours.factors.closeBalls} of ${last.ours.balls} balls`);
  await expect(page.getByRole("region", {name:"Previous matches"}).locator(".match-factors")).toHaveCount(0);
});

test("one re-roll skips two unusable squads and submits a legal final pick on mobile", async ({page}) => {
  await page.setViewportSize({width: 390, height: 844});
  await page.addInitScript(() => {
    const random = crypto.getRandomValues.bind(crypto);
    crypto.getRandomValues = <T extends ArrayBufferView<ArrayBuffer>>(values: T) => {
      if (values instanceof Uint32Array && values.length === 3) {
        values.set([26, 0, 0]);
        return values;
      }
      return random(values);
    };
  });
  await page.goto("/play");
  await page.getByRole("button", {name: "Set formation"}).click();
  await page.getByRole("button", {name: "Bat deep"}).click();
  await page.getByRole("button", {name: "Apply formation"}).click();
  const roll = page.getByRole("button", {name: "Roll squad"});
  for (const [name, position] of [
    ["Ajinkya Rahane", 1], ["Brad Hodge", 3], ["Karun Nair", 2], ["Suresh Raina", 4], ["MS Dhoni", 5],
    ["Ross Taylor", 6], ["Dwayne Smith", 8], ["Sunil Narine", 9], ["Digvesh Singh Rathi", 10], ["Ashok Dinda", 11],
  ] as const) {
    await roll.click();
    await pick(page, name).click();
    await slot(page, name, position).click();
  }
  await roll.click();
  await expect(page.getByRole("table", {name: /Pune Warriors 2011/})).toBeVisible();
  await page.getByLabel("Eligible only").check();
  await pick(page, "Murali Kartik").click();
  const reroll = page.getByRole("button", {name: "Re-roll", exact: true});
  await reroll.click();
  // RCB 2026 and KXIP 2011 cannot fill No. 7 in this XI.
  await expect(page.getByRole("table", {name: /Royal Challengers Bangalore 2012/})).toBeVisible();
  await expect(page.getByText("2 re-rolls left")).toBeVisible();
  await expect(reroll).toBeDisabled();
  await expect(page.getByText("No other squad can complete your XI from here.")).toBeVisible();
  await expect(page.getByRole("group", {name: /Available batting slots/})).toHaveCount(0);
  await pick(page, "Zaheer Khan").click();
  await slot(page, "Zaheer Khan", 7).click();
  await page.getByRole("button", {name: /^Appoint .+ captain$/}).first().click();
  await page.getByRole("button", {name: "Play tournament"}).click();
  await expect(page.getByRole("region", {name: "Match in progress"})).toBeVisible();
});

for (const status of [429, 503]) test(`HTML ${status} preserves the Daily XI and only retries on request`, async ({page}) => {
  await page.goto("/daily");
  const play = await draftXI(page);
  await page.getByLabel("Team name").fill("Patient XI");
  const requests: string[] = [];
  await page.route("**/api/game", route => {
    requests.push(route.request().method());
    if (requests.length === 1) return route.fulfill({status, headers: {"Retry-After": "2"},
      contentType: "text/html", body: "<h1>Please wait</h1>"});
    return route.continue();
  });
  await play.click();
  await page.getByRole("button", {name: "Lock and play"}).click();
  await expect(page.locator(".lineup-submit").getByRole("alert")).toContainText(status === 429 ? "Too many requests" : "busy");
  await expect(play).toBeDisabled();
  await expect(play).toBeEnabled();
  await expect(page.getByLabel("Team name")).toHaveValue("Patient XI");
  expect(requests).toEqual(["POST"]);
  await play.click();
  await page.getByRole("button", {name: "Lock and play"}).click();
  await expect(page.getByRole("region", {name: "Match in progress"})).toBeVisible();
  expect(requests).toEqual(["POST", "POST"]);
});

test("Daily Draft recovers a lost submission response without posting a second XI", async ({page}) => {
  await page.goto("/daily");
  const play = await draftXI(page);
  let submissions = 0;
  let checks = 0;
  await page.route("**/api/game", async (route) => {
    if (route.request().method() === "POST") {
      submissions++;
      const response = await route.fetch();
      expect(response.status()).toBe(200);
      await route.abort("connectionreset");
    } else {
      checks++;
      if (checks === 1) await route.fulfill({status: 503, json: {error: "Reconnect"}});
      else await route.continue();
    }
  });
  await play.click();
  await page.getByRole("button", {name: "Lock and play"}).click();
  await expect(page.getByRole("status").filter({hasText: "Checking for your saved result"})).toBeVisible();
  await expect(page.getByRole("region", {name: "Match in progress"})).toBeVisible();
  expect(submissions).toBe(1);
  expect(checks).toBeGreaterThan(1);
});

test("Daily Draft recovers a committed run after a JSON gateway timeout", async ({page}) => {
  await page.goto("/daily");
  const play = await draftXI(page);
  let submissions = 0;
  await page.route("**/api/game", async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    submissions++;
    const response = await route.fetch();
    expect(response.status()).toBe(200);
    return route.fulfill({status: 504, json: {error: "Gateway timed out"}});
  });
  await play.click();
  await page.getByRole("button", {name: "Lock and play"}).click();
  await expect(page.getByRole("region", {name: "Match in progress"})).toBeVisible();
  expect(submissions).toBe(1);
});

test("Daily Draft confirms once, ranks the team and restores its scorecard after reload", async ({page}) => {
  await page.goto("/daily");
  const play = await draftXI(page);
  await page.getByLabel("Team name").fill("Daily browser XI");
  await play.click();
  await page.getByRole("button", {name: "Edit XI"}).click();
  await play.click();
  await page.route("**/api/game", route => route.abort(), {times: 1});
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent("pageshow", {persisted: true})));
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByRole("button", {name: "Retry connection"}).click();
  await expect(page.getByLabel("Team name")).toHaveValue("Daily browser XI");
  await play.click();
  await page.getByRole("button", {name: "Lock and play"}).click();
  await page.getByRole("button", {name: "Skip to score"}).click();
  await page.getByRole("link", {name: "Draft room"}).click();
  await page.getByRole("link", {name: "Resume tournament"}).click();
  await expect(page.getByRole("button", {name: "Play match 2", exact: true})).toBeVisible();
  await page.getByRole("button", {name: "Show all results"}).click();
  await expect(page.getByRole("link", {name: /Daily rank #/})).toBeVisible();
  await expect(page.getByRole("link", {name: /All-time rank #/})).toBeVisible();
  const scorecard = page.getByRole("region", {name: "Current match scorecard"});
  const result = await scorecard.innerText();
  await page.getByRole("navigation").getByRole("link", {name: "Rankings"}).click();
  await expect(page.getByRole("row", {name: /Daily browser XI/}).filter({hasText: "Your XI"})).toHaveCount(1);
  await page.getByRole("button", {name: "All-time"}).click();
  await expect(page.getByRole("row", {name: /Daily browser XI/}).filter({hasText: "Your XI"})).toHaveCount(1);
  await expect(page.getByRole("button", {name: /View lineup/})).toHaveCount(0);
  await page.getByRole("button", {name: "Previous format"}).click();
  await expect(page.getByRole("heading", {name: "No previous-format teams"})).toBeVisible();
  await page.getByRole("link", {name: "Daily", exact: true}).click();
  await expect(page.getByRole("button", {name: "View your result"})).toBeVisible();
  await page.reload();
  await page.getByRole("button", {name: "View your result"}).click();
  await expect(scorecard).toHaveText(result, {useInnerText: true});
  await expect(page.getByRole("button", {name: "Play again"})).toHaveCount(0);
});

test("a mobile pick near the bottom of a roster brings the next roll back into view", async ({page}) => {
  await page.setViewportSize({width: 390, height: 740});
  await page.goto("/play");
  const roll = page.getByRole("button", {name: "Roll squad"});
  await roll.click();
  const eligible = page.getByRole("table").getByRole("button", {name: /^Select /, disabled: false});
  await eligible.last().click();
  const place = page.getByRole("group", {name: /Available batting slots/}).getByRole("button").first();
  await expect(place).toBeInViewport();
  await place.click();
  await expect(roll).toBeInViewport();
  await expect(page.getByRole("button", {name: "Restart XI"})).toBeVisible();
  await expect(page.getByRole("button", {name: /undo/i})).toHaveCount(0);
});

test("mobile Review XI shows the entire pitch and a way back to the selected squad", async ({page}) => {
  await page.setViewportSize({width: 390, height: 740});
  await page.goto("/free");
  await pick(page, "Rohit Sharma").click();
  await page.getByRole("button", {name: /Review XI/}).click();
  const pitch = page.getByRole("group", {name: "Playing XI batting order"});
  await expect(pitch).toBeInViewport({ratio: 1});
  await expect(page.getByRole("heading", {name: "Your playing XI"})).toBeInViewport();
  const back = page.getByRole("button", {name: "Back to squad"});
  await expect(back).toBeInViewport();
  await back.click();
  await expect(slot(page, "Rohit Sharma", 1)).toBeInViewport();
});

test("a dropped response keeps the XI and allows a retry", async ({page}) => {
  await page.goto("/free");
  await page.getByRole("button", {name: "Quick fill"}).click();
  const captain = page.getByRole("button", {name: /^Appoint .+ captain$/}).first();
  await captain.click();
  const play = page.getByRole("button", {name: "Play tournament"});
  await page.route("**/api/game", (route) => route.abort("connectionreset"), {times: 1});
  await play.click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("Your picks are safe");
  await expect(captain).toHaveAttribute("aria-pressed", "true");
  await expect(play).toBeEnabled();
  await play.click();
  await expect(page.getByRole("region", {name: "Match in progress"})).toBeVisible();
});

test("Solo can roll over a local phone connection without randomUUID", async ({page}) => {
  await page.addInitScript(() => Object.defineProperty(window.crypto, "randomUUID", {value: undefined}));
  await page.goto("/play");
  await page.getByRole("button", {name: "Roll squad"}).click();
  await expect(page.getByRole("table", {name: /player roster/})).toBeVisible();
});

test("a custom Solo formation survives re-rolls through the last legal pick", async ({page}) => {
  await page.goto("/play");
  await page.getByRole("button", {name: "Set formation"}).click();
  await page.getByRole("button", {name: "Bat deep"}).click();
  await page.getByRole("button", {name: "Apply formation"}).click();
  const play = await draftXI(page, true);
  const request = page.waitForRequest(req => req.method() === "POST" && req.url().endsWith("/api/game"));
  await play.click();
  expect((await request).postDataJSON().lineup.formation).toEqual({BAT: 5, WK: 1, AR: 2, BOWL: 3});
  await expect(page.getByRole("region", {name: "Match in progress"})).toBeVisible();
});

test("Daily formation editing keeps picked players, and refresh clears the mix", async ({page}) => {
  await page.goto("/daily");
  await page.getByRole("button", {name: "Set formation"}).click();
  await page.getByRole("button", {name: "Apply formation"}).click();
  await page.getByRole("button", {name: "Roll squad"}).click();
  const roster = page.getByRole("table", {name: /player roster/});
  await roster.getByRole("button", {name: /^Select /, disabled: false}).first().click();
  await page.getByRole("group", {name: /Available batting slots/}).getByRole("button").first().click();
  await page.getByRole("button", {name: "Edit formation"}).click();
  await expect(page.getByRole("dialog")).toContainText("1 picked");
  await page.getByRole("button", {name: "All-round", exact: true}).click();
  await page.getByRole("button", {name: "Apply formation"}).click();
  await expect(page.getByRole("heading", {name: "Pick 2 of 11"})).toBeVisible();
  await page.reload();
  await expect(page.getByRole("button", {name: "Set formation"})).toBeVisible();
  await expect(page.getByRole("heading", {name: "Pick 1 of 11"})).toBeVisible();
});

test("lower-order search and swaps accept a bowler with no innings while No. 7 stays restricted", async ({page}) => {
  await page.setViewportSize({width: 375, height: 812});
  await page.goto("/free");
  await pick(page, "Jayant Yadav").click();
  const places = page.getByRole("group", {name: /Available batting slots for Jayant Yadav/});
  await expect(places.getByRole("button")).toHaveText(["8", "9", "10", "11"]);
  await slot(page, "Jayant Yadav", 8).click();
  await page.getByRole("combobox", {name: "Filter by batting slot"}).selectOption("11");
  await page.getByRole("searchbox").fill("Krunal Pandya 2020");
  await page.getByRole("button", {name: /Krunal Pandya · MI 2020/}).click();
  await slot(page, "Krunal Pandya", 11).click();
  const order = page.getByRole("list", {name: "Batting order", exact: true});
  const select = (name: string) => order.getByRole("button", {name: new RegExp("^\\d+ " + name)}).click();
  await select("Jayant Yadav");
  await select("Krunal Pandya");
  await expect(order.getByRole("listitem").nth(10)).toContainText("Jayant Yadav");
  await select("Jayant Yadav");
  await order.getByRole("button", {name: "7 Open batting slot", exact: true}).click();
  await expect(page.getByRole("complementary").getByRole("status")).toContainText("did not bat at No. 7");
  await page.getByRole("button", {name: "Quick fill"}).click();
  await expect(order.getByRole("listitem").nth(10)).toContainText("Jayant Yadav");
});
