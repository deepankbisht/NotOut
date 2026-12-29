import AxeBuilder from "@axe-core/playwright";
import {expect, test} from "@playwright/test";
import {archiveMatchHref, archiveSeasons} from "../lib/ipl-history";

test("phone footer links have room to tap and formation closes back to its trigger", async ({page}) => {
  await page.setViewportSize({width: 320, height: 704});
  await page.goto("/free");
  const form = page.getByRole("button", {name: "Set formation"});
  await form.press("Enter");
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(form).toBeFocused();
  const footer = page.getByRole("contentinfo");
  for (const link of await footer.getByRole("link").all()) {
    const box = await link.boundingBox();
    expect(box!.height).toBeGreaterThanOrEqual(24);
    expect(box!.x + box!.width).toBeLessThanOrEqual(320);
  }
});

test("live delivery history announces a single as one run", async ({page}) => {
  await page.goto("/free");
  await page.getByRole("button", {name: "Quick fill"}).click();
  await page.getByRole("button", {name: /^Appoint .+ captain$/}).first().click();
  await page.getByRole("button", {name: "Play tournament"}).click();
  const recent = page.getByRole("list", {name: "Last six deliveries"});
  await expect(recent.getByRole("listitem", {name: "1 run", exact: true}).first()).toBeVisible({timeout: 20000});
});

test("main pages and an unranked tournament meet automated accessibility checks", async ({page}, info) => {
  test.setTimeout(120_000);
  const issues: string[] = [];
  async function check(screen: string) {
    await page.evaluate(() => document.fonts.ready);
    const results = await new AxeBuilder({page})
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
    for (const violation of results.violations) {
      const first = violation.nodes[0];
      issues.push([screen, violation.id, violation.nodes.length, first.target.join(" "), first.failureSummary].join(" · "));
    }
  }
  const season = archiveSeasons[0];
  const final = season.matches.find(({id}) => id === season.final)!;
  for (const path of ["/", "/play", "/daily", "/multiplayer", "/rankings", "/how-to-play", "/about", "/squads",
    `/seasons/${season.year}`, `/squads/${season.champion}`, archiveMatchHref(season.year, final), "/free"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", {level: 1})).toBeVisible();
    await check(path);
    if (path === "/" && info.project.name === "e2e") {
      const desktop = page.viewportSize()!;
      await page.getByRole("button", {name: "Switch to Light mode"}).click();
      await check("Pavilion homepage");
      await page.setViewportSize({width: 375, height: 812});
      await check("Pavilion phone homepage");
      await page.getByRole("button", {name: "Switch to Dark mode"}).click();
      await check("Night Game phone homepage");
      await page.setViewportSize(desktop);
    }
  }
  if (info.project.name === "e2e") await page.setViewportSize({width: 375, height: 812});
  await page.getByRole("button", {name: "Quick fill"}).click();
  await page.getByRole("button", {name: /^Appoint .+ captain$/}).first().click();
  await check("Playing XI");
  await page.getByRole("button", {name: "Play tournament"}).click();
  await page.getByRole("button", {name: "Pause"}).click();
  await check("Live match");
  await page.getByRole("button", {name: "Show all results"}).click();
  await page.getByRole("button", {name: "Team card", exact: true}).click();
  await check("Final scorecard");
  expect(issues).toEqual([]);
});
