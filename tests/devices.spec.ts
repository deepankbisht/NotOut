import {expect, test, type Page} from "@playwright/test";
import {archiveMatchHref, archiveSeasons} from "../lib/ipl-history";

async function checkTables(page: Page, selector: string) {
  await page.evaluate(() => document.fonts.ready);
  const widths = await page.locator(selector).evaluateAll((tables) =>
    tables.map((table) => table.scrollWidth - table.parentElement!.clientWidth));
  expect(widths.length).toBeGreaterThan(0);
  expect(Math.max(...widths), "All scorecard figures should fit the panel").toBeLessThanOrEqual(1);
}

test("phone and laptop users can set an XI and read all four innings tables", async ({page, isMobile}) => {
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
  await page.getByLabel("Team name").fill("Super Kings United 2026");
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
  await expect(page.getByRole("button", {name: "Download team card"})).toBeVisible();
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
  await checkTables(page, ".draft-table");
  await expect(page.getByRole("button", {name: "Select Rohit Sharma"})).toBeVisible();
  const pick = page.getByRole("button", {name: "Select Rohit Sharma"});
  const box = await pick.boundingBox();
  expect(box!.height).toBeGreaterThanOrEqual(40);
});
