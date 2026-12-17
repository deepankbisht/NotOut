import {expect, test} from "@playwright/test";
import {archiveSeasons, archiveMatchHref} from "../lib/ipl-history";

test("navigation, archive and draft pages fit phone and tablet viewports", async ({page}) => {
  const season = archiveSeasons[0];
  const final = season.matches.find(({id}) => id === season.final)!;
  const paths = ["/", "/play", "/free", "/daily", "/how-to-play", "/rankings", "/squads",
    `/seasons/${season.year}`, `/squads/${season.champion}`, archiveMatchHref(season.year, final)];
  const failures: string[] = [];
  page.on("pageerror", (error) => failures.push(error.message));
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

test("role filters fit on one line and a full Free Draft shows the XI without blocked picks", async ({page}) => {
  await page.goto("/free");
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
  await page.getByRole("button", {name: /^Remove /}).first().click();
  await expect(page.getByRole("combobox", {name: "Filter by batting slot"})).toHaveValue("1");
  await expect(page.getByRole("button", {name: "Quick fill"})).toBeVisible();
});
