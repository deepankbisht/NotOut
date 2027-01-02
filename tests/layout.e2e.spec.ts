import {expect, test} from "@playwright/test";
import {archiveSeasons, archiveMatchHref} from "../lib/ipl-history";

test("both appearances show the cricket hero and XI builder, and switching keeps the draft intact", async ({page}) => {
  await page.goto("/");
  await expect(page).toHaveTitle("IPL Draft Challenge | NotOut");
  await expect(page.locator('meta[name="application-name"]')).toHaveAttribute("content", "NotOut");
  await expect(page.getByRole("contentinfo")).toContainText("NotOut");
  const logo = page.getByRole("link", {name: "NotOut home"});
  await expect(logo).toHaveText("NotOut");
  const field = page.getByRole("img", {name: "Eleven places in your playing XI"});
  const hero = page.getByRole("img", {name: "A cricket batter follows through under the stadium floodlights"});
  await expect(hero).toBeVisible();
  await expect.poll(() => hero.evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth > 0)).toBe(true);
  const pavilion = page.getByRole("button", {name: "Switch to Light mode"});
  const night = page.getByRole("button", {name: "Switch to Dark mode"});
  await expect(pavilion).toBeVisible();
  for (const width of [1280, 320]) {
    await page.setViewportSize({width, height: 800});
    await expect(logo).toBeInViewport({ratio: 1});
    await expect(field).toBeVisible();
    await expect(field.locator(".blueprint-slots span")).toHaveCount(11);
    await pavilion.click();
    await expect(logo).toBeInViewport({ratio: 1});
    await expect(night).toBeVisible();
    await expect(field).toBeVisible();
    await expect(page.getByRole("region", {name: "Game modes"}).getByRole("link")).toHaveCount(5);
    await night.click();
  }
  await pavilion.click();
  await page.reload();
  await expect(night).toBeVisible();
  await page.getByRole("link", {name: /Free Draft Pick/}).click();
  await page.getByRole("button", {name: "Quick fill"}).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "pavilion");
  const pitch = page.getByRole("group", {name: "Playing XI batting order"});
  await expect(pitch.getByRole("listitem")).toHaveCount(11);
  const lineup = await pitch.innerText();
  await night.click();
  await expect(pavilion).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "night");
  expect(await pitch.innerText()).toBe(lineup);
  await expect(page.getByRole("button", {name: /^Appoint .+ captain$/}).first()).toBeVisible();
});

test("Dark mode previews the focused or hovered mode and starts the matching draft", async ({page}) => {
  await page.goto("/");
  const modes = page.getByRole("region", {name: "Game modes"}).getByRole("link");
  await expect(page.getByRole("link", {name: "Start solo draft", exact: true})).toBeVisible();
  await modes.nth(3).hover();
  await expect(page.getByRole("link", {name: "Build your XI", exact: true})).toHaveAttribute("href", "/free?invite=1");
  await modes.nth(2).focus();
  await page.getByRole("link", {name: "Start free draft", exact: true}).click();
  await expect(page).toHaveURL(/\/free$/);
});

for (const theme of ["night", "pavilion"]) test(`${theme} keeps the selected draft during a slow crossing to its start button`, async ({page}) => {
  // Use a fixed layout when measuring the precise path through the second row.
  await page.emulateMedia({reducedMotion: "reduce"});
  await page.clock.install();
  await page.setViewportSize({width: 1366, height: 768});
  await page.goto("/");
  if (theme === "pavilion") await page.getByRole("button", {name: "Switch to Light mode"}).click();
  const modes = page.getByRole("region", {name: "Game modes"}).getByRole("link");
  const solo = modes.first();
  const start = page.locator(".mode-detail a");
  await expect(start).toHaveAttribute("href", "/play");
  await page.locator(".draft-selection-grid").scrollIntoViewIfNeeded();
  await solo.hover();
  await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now()) + 1000));
  const origin = (await solo.boundingBox())!;
  const daily = (await modes.nth(1).boundingBox())!;
  const target = (await start.boundingBox())!;
  const x = origin.x + origin.width / 2, y = origin.y + origin.height / 2;
  const crossed = daily.y + daily.height / 3;
  const at = (crossed - y) / (target.y + target.height / 2 - y);
  await page.mouse.move(x + (target.x + target.width / 2 - x) * at, crossed);
  expect(await modes.nth(1).evaluate(el => el.matches(":hover"))).toBe(true);
  await page.clock.fastForward(180);
  expect(await start.getAttribute("href")).toBe("/play");
  await page.mouse.move(target.x + target.width / 2, target.y + target.height / 2);
  await page.clock.fastForward(500);
  expect(await start.getAttribute("href")).toBe("/play");
  // Resting on Daily must still switch the preview.
  await modes.nth(1).hover();
  await page.clock.fastForward(600);
  await expect(start).toHaveAttribute("href", "/daily");
  await page.clock.resume();
  await start.click();
  await expect(page).toHaveURL(/\/daily$/);
});

test("Dark mode keeps the selected draft while crossing another row to its start button", async ({page}) => {
  await page.setViewportSize({width: 1366, height: 768});
  await page.goto("/");
  const solo = page.getByRole("region", {name: "Game modes"}).getByRole("link").first();
  await solo.hover();
  const start = page.locator(".mode-detail a");
  await expect(start).toHaveAttribute("href", "/play");
  await page.locator(".draft-selection-grid").scrollIntoViewIfNeeded();
  for (const steps of [10, 60]) {
    await solo.hover();
    const box = (await start.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, {steps});
    expect(await start.getAttribute("href")).toBe("/play");
  }
  await start.click();
  await expect(page).toHaveURL(/\/play$/);
});

test("roster actions stay on one line and inside their cell", async ({page}) => {
  await page.goto("/free");
  await page.getByRole("button", {name:"Roll squad"}).click();
  const select = page.getByRole("button", {name: /^Select /, disabled:false}).first();
  for (const width of [1366, 950, 760, 390, 320]) {
    await page.setViewportSize({width, height: 800});
    await expect(select).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    const fits = await select.evaluate(button => {
      const range = document.createRange();
      range.selectNodeContents(button);
      const cell = button.closest("td")!.getBoundingClientRect();
      const box = button.getBoundingClientRect();
      return range.getClientRects().length === 1 && box.left >= cell.left && box.right <= cell.right;
    });
    expect(fits, `Select action at ${width}px`).toBe(true);
  }
});

test("the home page offers five game modes and a link to the selected leaderboard", async ({page}) => {
  await page.setViewportSize({width: 360, height: 780});
  await page.goto("/");
  const modes = page.getByRole("region", {name: "Game modes"});
  const choices = modes.getByRole("link");
  await expect(choices).toHaveCount(5);
  expect(await choices.evaluateAll(items => items.map(item => item.getAttribute("href"))))
    .toEqual(["/play", "/daily", "/free", "/free?invite=1", "/multiplayer"]);
  const board = page.getByRole("region", {name: "IPL rankings"});
  await board.getByRole("button", {name: "All-time"}).click();
  await board.getByRole("link", {name: /View full rankings/}).click();
  await expect(page).toHaveURL(/\/rankings\?view=all$/);
  await expect(page.getByRole("button", {name: "All-time"})).toHaveAttribute("aria-pressed", "true");
});

test("navigation, archive and draft pages fit phone and tablet viewports", async ({page}) => {
  const season = archiveSeasons[0];
  const final = season.matches.find(({id}) => id === season.final)!;
  const paths = ["/", "/play", "/free", "/daily", "/multiplayer", "/how-to-play", "/about", "/rankings", "/squads",
    `/seasons/${season.year}`, `/squads/${season.champion}`, archiveMatchHref(season.year, final)];
  const failures: string[] = [];
  page.on("pageerror", (error) => failures.push(error.message));
  page.on("console", message => {
    if (message.type() === "error" && /hydration|Context\.Provider/i.test(message.text())) failures.push(message.text());
  });
  for (const path of paths) {
    const response = await page.goto(path);
    expect(response?.ok(), path).toBe(true);
    await expect(page.getByRole("heading", {level: 1})).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    for (const width of [320, 360, 390, 412, 540, 541, 600, 681, 768, 901, 1024, 1366, 1440]) {
      await page.setViewportSize({width, height: 800});
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      if (overflow > 0) failures.push(`${path} at ${width}px overflows by ${overflow}px`);
    }
  }
  expect(failures).toEqual([]);
});

test("the draft ships a compact roster without simulation profiles", async ({page}) => {
  await page.goto("/free");
  await page.getByRole("button", {name: "Quick fill"}).waitFor();
  const assets = await page.evaluate(() => performance.getEntriesByType("resource")
    .filter((e) => e.name.includes("/_next/static/") && e.name.endsWith(".js"))
    .map((e) => (e as PerformanceResourceTiming).decodedBodySize));
  expect(Math.max(...assets)).toBeGreaterThan(0);
  expect(Math.max(...assets)).toBeLessThan(500_000);
});

test("Free Draft keeps the first roll and count readable on a small phone", async ({page}) => {
  await page.setViewportSize({width:320, height:740});
  await page.goto("/free");
  const roll = page.getByRole("button", {name:"Roll squad"});
  await expect(roll).toBeEnabled();
  await page.evaluate(() => document.fonts.ready);
  await expect(page.getByText("3 re-rolls left")).toBeVisible();
  const heading = page.getByRole("heading", {name:"Pick 1 of 11"});
  expect(await heading.evaluate(h => h.clientHeight / parseFloat(getComputedStyle(h).lineHeight))).toBeLessThan(1.1);
  await expect(roll).toBeInViewport({ratio:1});
});

test("role filters fit on one line and a full Free Draft shows the XI without blocked picks", async ({page}) => {
  await page.goto("/free");
  await page.getByRole("button", {name:"Roll squad"}).click();
  await page.evaluate(() => document.fonts.ready);
  for (const width of [320, 375, 390, 412, 480]) {
    await page.setViewportSize({width, height: 812});
    const sizes = await page.getByLabel("Filter by player role").getByRole("button").evaluateAll((buttons) =>
      buttons.map((button) => [button.getBoundingClientRect().height, button.scrollWidth - button.clientWidth]));
    expect(sizes.length).toBe(5);
    for (const [height, overflow] of sizes) {
      expect(height, "Filter height at " + width).toBeLessThanOrEqual(44);
      expect(overflow).toBeLessThanOrEqual(1);
    }
  }
  await page.setViewportSize({width: 1280, height: 720});
  await page.getByRole("button", {name: "Quick fill"}).click();
  await expect(page.getByRole("table", {name: "Drafted players"}).locator("tbody tr")).toHaveCount(11);
  await expect(page.getByText("Your XI is full.")).toHaveCount(0);
  await expect(page.getByRole("button", {name: /^Remove /})).toHaveCount(0);
  await page.getByRole("button", {name:"Restart XI"}).click();
  await expect(page.getByRole("button", {name: "Roll squad"})).toBeEnabled();
  await expect(page.getByRole("button", {name: "Quick fill"})).toBeVisible();
});
