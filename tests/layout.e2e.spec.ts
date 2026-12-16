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
    for (const width of [320, 390, 412, 600, 768, 1024]) {
      await page.setViewportSize({width, height: 800});
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      if (overflow > 0) failures.push(`${path} at ${width}px overflows by ${overflow}px`);
    }
  }
  expect(failures).toEqual([]);
});
