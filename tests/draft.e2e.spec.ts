import {expect, test, type Page} from "@playwright/test";

const pick = (page: Page, name: string) => page.getByRole("button", {name: `Select ${name}`, exact: true});
const slot = (page: Page, name: string, position: number) =>
  page.getByRole("button", {name: `Place ${name} at No. ${position}`, exact: true});

test("draft routes ignore manual franchise and season links and wait for a roll", async ({page}) => {
  for (const path of ["/free?", "/play?", "/daily?", "/free?invite=1&"]) {
    await page.goto(path + "squad=mi-2020&team=MI&year=2020&seed=chosen");
    await expect(page.getByRole("button",{name:"Roll squad"})).toBeEnabled();
    await expect(page.getByLabel("Franchise and season")).toHaveCount(0);
    await expect(page.getByRole("searchbox",{name:"Search all IPL players"})).toHaveCount(0);
    await expect(page.getByRole("table",{name:/player roster/})).toHaveCount(0);
  }
});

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

// Fixed draws exercise historical names and slots in the UI only. The real
// server rejects these seeds on submission, as the mobile test below verifies.
async function practiceRoster(page: Page, seed = "338") {
  await page.route("**/api/game?draw=practice", route => route.fulfill({json: {seed}}));
  await page.goto("/free?squad=rr-2026");
  await page.getByRole("button", {name: "Roll squad"}).click();
  await expect(page.getByRole("table", {name: /player roster/})).toBeVisible();
}

test("Free Draft locks a pick, previews strength and only offers its next rolled squad", async ({page}) => {
  await practiceRoster(page);
  await pick(page, "Rohit Sharma").click();
  await slot(page, "Rohit Sharma", 1).click();
  const strength = page.getByRole("group", {name: "XI strength"});
  await expect(strength).toContainText("BAT");
  await expect(strength).toContainText(/\d+\.\d/);
  await expect(page.getByRole("button",{name:/^Remove /})).toHaveCount(0);
  await expect(page.getByRole("table", {name: /player roster/})).toHaveCount(0);
  await page.getByRole("button", {name: "Roll squad"}).click();
  await expect(page.getByRole("table", {name: /Sunrisers Hyderabad 2014/})).toBeVisible();
  await page.getByRole("checkbox", {name: "Eligible only"}).check();
  await expect(page.getByRole("table").getByRole("button", {disabled: true})).toHaveCount(0);
  await expect(pick(page, "Rohit Sharma")).toHaveCount(0);
});

test("Free Draft recovers from a failed draw without falling back to a manual pick", async ({page}) => {
  await page.route("**/api/game?draw=practice", route => route.abort(), {times: 1});
  await page.goto("/free");
  await expect(page.getByRole("button", {name: "Roll squad"})).toBeDisabled();
  await expect(page.getByRole("button", {name: "Quick fill"})).toBeDisabled();
  await page.getByRole("button", {name: "Retry draw"}).click();
  await page.getByRole("button", {name: "Roll squad"}).click();
  await expect(page.getByRole("table", {name: /player roster/})).toBeVisible();
});

test("Free Draft re-rolls, keeps the first pick and auto-rolls the remaining ten", async ({page}) => {
  await page.goto("/free");
  await page.getByRole("button", {name: "Roll squad"}).click();
  const reroll = page.getByRole("button", {name: "Re-roll", exact:true});
  for (let i=0; i<3; i++) await reroll.click();
  await expect(reroll).toBeDisabled();
  await page.getByRole("table").getByRole("button", {name: /^Select /, disabled:false}).first().click();
  await page.getByRole("group", {name:/Available batting slots/}).getByRole("button").first().click();
  await page.getByRole("button", {name: "Quick fill"}).click();
  await page.getByRole("button", {name:/^Appoint .+ captain$/}).first().click();
  const submitted = page.waitForRequest(req=>req.method()==="POST" && req.url().endsWith("/api/game"));
  await page.getByRole("button", {name:"Play tournament"}).click();
  const {lineup} = (await submitted).postDataJSON();
  expect(lineup.draft.picks.map((p:{draw:number})=>p.draw)).toEqual(Array.from({length:11},(_,i)=>i+3));
  await expect(page.getByRole("region", {name:"Match in progress"})).toBeVisible();
});

test("Warner's 516-run season has the same rating in the archive and Free Draft", async ({page}) => {
  await page.goto("/squads/dc-2023");
  const row = page.getByRole("row").filter({hasText: "David Warner"});
  await expect(row.getByRole("cell", {name: "516", exact: true})).toBeVisible();
  const rating = row.getByRole("cell").last();
  await expect(rating).toHaveText("86");
  await expect(rating).toHaveAttribute("title", /Season performance 88 · Season impact 80/);
  await practiceRoster(page, "141");
  await expect(page.getByRole("row").filter({hasText: "David Warner"}).getByLabel("Season rating 86")).toBeVisible();
});

test("the archive and Free Draft agree on the rating limit for a short season", async ({page}) => {
  await page.goto("/squads/csk-2024");
  const row = page.getByRole("row").filter({hasText: "Matheesha Pathirana"});
  await expect(row.getByRole("cell").last()).toHaveText("89");
  await expect(row.getByRole("cell").last()).toHaveAttribute("title", /capped at 89/i);
  await practiceRoster(page, "327");
  await expect(page.getByRole("row").filter({hasText: "Matheesha Pathirana"}).getByLabel("Season rating 89")).toBeVisible();
  await page.goto("/how-to-play");
  const limits = page.getByLabel("Minimum matches for each rating");
  await expect(limits).toContainText(/90\+\s*7 matches/);
  await expect(limits).toContainText(/95\+\s*12 matches/);
});

test("a batting slot filters a mobile roster and only offers placement at that number", async ({page}) => {
  await page.setViewportSize({width: 360, height: 780});
  await practiceRoster(page);
  await page.getByRole("button", {name: /Review XI/}).click();
  await page.getByRole("button", {name: "Find players for No. 2", exact: true}).click();
  const position = page.getByRole("combobox", {name: "Filter by batting slot"});
  await expect(position).toBeInViewport();
  await expect(position).toHaveValue("2");
  await expect(pick(page, "Suryakumar Yadav")).toHaveCount(0);
  await pick(page, "Rohit Sharma").click();
  await expect(slot(page, "Rohit Sharma", 1)).toHaveCount(0);
  await slot(page, "Rohit Sharma", 2).click();
  await page.getByRole("button", {name:"Roll squad"}).click();
  await expect(position).toHaveValue("0");
  await expect(page.getByRole("list", {name: "Batting order"}).getByRole("listitem").nth(1)).toContainText("Rohit Sharma");
});

test("Free Draft counts eligible players within the rolled squad", async ({page}) => {
  await page.setViewportSize({width: 360, height: 780});
  await practiceRoster(page);
  const position = page.getByRole("combobox", {name: "Filter by batting slot"});
  await position.selectOption("11");
  await page.getByRole("button", {name: "BAT", exact: true}).click();
  await expect(page.getByText(/No eligible players match this filter at No. 11/)).toBeVisible();
  await expect(page.locator(".eligibility-bar")).toContainText("0 available");
  await page.getByRole("button", {name: "Clear filters"}).click();
  const choices = page.getByRole("table").getByRole("button", {name: /^Select /, disabled: false});
  await expect(position).toHaveValue("0");
  await expect(page.locator(".eligibility-bar")).toContainText(`${await choices.count()} available`);
  await expect(page.getByRole("searchbox")).toHaveCount(0);
});

test("the pitch offers exactly the legal batting positions and a placed player can move", async ({page}) => {
  await practiceRoster(page);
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
  await page.getByRole("button", {name: "Roll squad"}).click();
  await pick(page, "Shikhar Dhawan").click();
  await expect(targets).toHaveCount(1);
  await targets.click();
  await expect(order.getByRole("listitem").first()).toContainText("Shikhar Dhawan");
  await order.getByRole("button", {name: /^1 Shikhar Dhawan/}).click();
  await order.getByRole("button", {name: "3 Open batting slot", exact: true}).click();
  await expect(page.getByRole("complementary").getByRole("status")).toContainText("did not bat at No. 3");
});

test("returning keeps the last random squad until refresh or restart", async ({page}) => {
  await page.goto("/free");
  const roll = page.getByRole("button", {name:"Roll squad"});
  await roll.click();
  await page.getByRole("table").getByRole("button", {name:/^Select /, disabled:false}).first().click();
  await page.getByRole("group", {name:/Available batting slots/}).getByRole("button").first().click();
  await roll.click();
  const roster = page.getByRole("table", {name: /player roster/});
  const name = await roster.getAttribute("aria-label");
  await page.getByRole("link", {name: "NotOut home"}).click();
  await page.getByRole("link", {name: /Free Draft Pick/}).click();
  await expect(page.getByRole("button", {name: /^Appoint .+ captain$/})).toHaveCount(1);
  await expect(roster).toHaveAttribute("aria-label",name!);
  await page.getByLabel("Filter by batting slot").selectOption({index:1});
  await page.getByRole("button", {name: "Restart XI"}).click();
  await expect(roll).toBeEnabled();
  await expect(roster).toHaveCount(0);
  await roll.click();
  await expect(page.getByLabel("Filter by batting slot")).toHaveValue("0");
  await page.reload();
  await expect(roll).toBeEnabled();
  await expect(roster).toHaveCount(0);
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

test("one re-roll skips unusable squads but the server rejects a client-chosen deck on mobile", async ({page}) => {
  await page.setViewportSize({width: 390, height: 844});
  await page.route("**/api/game?draw=solo", route => route.fulfill({json: {seed:"26-0-0"}}));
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
  await expect(page.getByRole("main").getByRole("alert")).toContainText("Restart your XI and roll again");
});

for (const status of [429, 503]) test(`HTML ${status} preserves the Daily XI and only retries on request`, async ({page}) => {
  await page.goto("/daily");
  const play = await draftXI(page);
  await expect(page.getByLabel("Team name")).toHaveCount(0);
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
  await expect(page.getByLabel("Team name")).toHaveCount(0);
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
  await expect(page.getByLabel("Team name")).toHaveCount(0);
  await play.click();
  await page.getByRole("button", {name: "Edit XI"}).click();
  await play.click();
  await page.route("**/api/game", route => route.abort(), {times: 1});
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent("pageshow", {persisted: true})));
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByRole("button", {name: "Retry connection"}).click();
  await expect(page.getByLabel("Team name")).toHaveCount(0);
  await play.click();
  await page.getByRole("button", {name: "Lock and play"}).click();
  await expect(page.getByRole("region", {name: "Match in progress"})).toBeVisible();
  await expect(page.getByLabel("Team name")).toHaveCount(0);
  await expect(page.locator("main")).not.toContainText(/My IPL XI|Anonymous/);
  await page.getByRole("button", {name: "Skip to score"}).click();
  await page.getByRole("link", {name: "Draft room"}).click();
  await page.getByRole("link", {name: "Resume tournament"}).click();
  await expect(page.getByRole("button", {name: "Play match 2", exact: true})).toBeVisible();
  await page.getByRole("button", {name: "Show all results"}).click();
  const prompt = page.getByRole("dialog", {name: "What would you like to name your team?"});
  await expect(prompt).toBeVisible();
  await expect(prompt.getByLabel("Team name")).toHaveValue("");
  await expect(prompt.getByRole("button",{name:"Save name"})).toBeDisabled();
  await prompt.getByLabel("Team name").fill("Daily browser XI");
  await prompt.getByRole("button",{name:"Save name"}).click();
  await expect(prompt).toHaveCount(0);
  await expect(page.locator(".draft-masthead")).toContainText("Daily browser XI");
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
  await expect(page.locator(".draft-masthead")).toContainText("Daily browser XI");
  await expect(prompt).toHaveCount(0);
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
  await practiceRoster(page);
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

test("lower-order rolls and swaps accept a bowler with no innings while No. 7 stays restricted", async ({page}) => {
  await page.setViewportSize({width: 375, height: 812});
  await practiceRoster(page);
  await pick(page, "Jayant Yadav").click();
  const places = page.getByRole("group", {name: /Available batting slots for Jayant Yadav/});
  await expect(places.getByRole("button")).toHaveText(["8", "9", "10", "11"]);
  await slot(page, "Jayant Yadav", 8).click();
  await page.getByRole("button", {name:"Roll squad"}).click();
  await page.getByRole("combobox", {name: "Filter by batting slot"}).selectOption("11");
  await pick(page, "Dale Steyn").click();
  await slot(page, "Dale Steyn", 11).click();
  const order = page.getByRole("list", {name: "Batting order", exact: true});
  const select = (name: string) => order.getByRole("button", {name: new RegExp("^\\d+ " + name)}).click();
  await select("Jayant Yadav");
  await select("Dale Steyn");
  await expect(order.getByRole("listitem").nth(10)).toContainText("Jayant Yadav");
  await select("Jayant Yadav");
  await order.getByRole("button", {name: "7 Open batting slot", exact: true}).click();
  await expect(page.getByRole("complementary").getByRole("status")).toContainText("did not bat at No. 7");
  await page.getByRole("button", {name: "Quick fill"}).click();
  await expect(order.getByRole("listitem").nth(10)).toContainText("Jayant Yadav");
});
