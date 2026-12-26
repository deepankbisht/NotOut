import {expect, test} from "@playwright/test";

test("the desktop story advances through all chapters and releases the page", async ({page}) => {
  await page.setViewportSize({width: 1280, height: 800});
  await page.goto("/");
  const journey = page.locator(".draft-journey");
  await expect(journey).toHaveAttribute("data-story-motion", "true");
  // Use actual scroll input; the story must respond without trapping subsequent content.
  const top = await journey.evaluate(element => element.getBoundingClientRect().top + scrollY);
  await page.evaluate(y => scrollTo({top: y, behavior: "instant"}), top);
  await expect(page.getByRole("heading", {name: "Different eras. Same team."})).toBeInViewport();
  await page.mouse.wheel(0, 1280);
  await expect.poll(() => page.getByRole("heading", {name: "One name. Extra weight."}).evaluate(element => {
    const box = element.getBoundingClientRect();
    return box.left >= 0 && box.right <= innerWidth;
  })).toBe(true);
  await page.mouse.wheel(0, 1280);
  await expect.poll(() => page.getByRole("heading", {name: "Earn your last over."}).evaluate(element => {
    const box = element.getBoundingClientRect();
    return box.left >= 0 && box.right <= innerWidth;
  })).toBe(true);
  await page.getByRole("link", {name: "Start a Free Draft", exact: true}).click();
  await expect(page).toHaveURL(/\/free$/);
  await expect(page.locator(".pin-spacer")).toHaveCount(0);
  await expect(page.getByRole("button", {name: "Quick fill", exact: true})).toBeVisible();
});

test("resizing and reduced motion preserve a readable vertical story", async ({page}) => {
  await page.setViewportSize({width: 1280, height: 800});
  await page.goto("/");
  await expect(page.locator(".draft-journey")).toHaveAttribute("data-story-motion", "true");
  await page.setViewportSize({width: 390, height: 844});
  await expect(page.locator(".pin-spacer")).toHaveCount(0);
  const chapters = page.locator(".journey-panel");
  await expect(chapters).toHaveCount(3);
  for (const chapter of await chapters.all()) {
    await chapter.scrollIntoViewIfNeeded();
    await expect(chapter.getByRole("heading")).toBeInViewport();
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  await page.emulateMedia({reducedMotion: "reduce"});
  await page.setViewportSize({width: 1280, height: 800});
  await expect(page.locator(".pin-spacer")).toHaveCount(0);
  const positions = await chapters.evaluateAll(elements => elements.map(element => element.getBoundingClientRect().top));
  expect(positions[1]).toBeGreaterThan(positions[0]);
  expect(positions[2]).toBeGreaterThan(positions[1]);
  await page.getByRole("link", {name: "NotOut home", exact: true}).click();
  await page.evaluate(() => scrollTo({top: 0, behavior: "instant"}));
  await expect(page.getByRole("link", {name: "Draft your XI", exact: true})).toBeInViewport();
});

test("the story and draft links remain available without JavaScript", async ({browser, baseURL}) => {
  const context = await browser.newContext({baseURL, javaScriptEnabled: false, viewport: {width:1280, height:800}});
  const page = await context.newPage();
  await page.goto("/");
  const chapters = page.locator(".journey-panel");
  const positions = await chapters.evaluateAll(elements => elements.map(element => element.getBoundingClientRect().top));
  expect(positions[1]).toBeGreaterThan(positions[0]);
  expect(positions[2]).toBeGreaterThan(positions[1]);
  await page.getByRole("link", {name: "Draft your XI", exact: true}).click();
  await expect(page).toHaveURL(/\/play$/);
  await context.close();
});


test("motion can be paused without losing story content or draft actions", async ({page}) => {
  await page.setViewportSize({width:1280, height:800});
  await page.goto("/");
  await expect(page.locator(".draft-journey")).toHaveAttribute("data-story-motion", "true");
  const ball = page.locator(".flight-ball");
  const initialFlight = await ball.evaluate(element => getComputedStyle(element).transform);
  await expect.poll(() => ball.evaluate(element => getComputedStyle(element).transform)).not.toBe(initialFlight);
  await page.locator(".cricket-ribbon").scrollIntoViewIfNeeded();
  const ribbon = page.locator(".ribbon-track");
  const initialRibbon = await ribbon.getAttribute("style");
  await expect.poll(() => ribbon.getAttribute("style")).not.toBe(initialRibbon);
  await page.getByRole("button", {name: "Pause animations", exact: true}).click();
  await expect(page.locator(".pin-spacer")).toHaveCount(0);
  await expect(page.getByRole("button", {name: "Resume animations", exact: true})).toHaveAttribute("aria-pressed", "true");
  const chapters = await page.locator(".journey-panel").evaluateAll(elements => elements.map(element => element.getBoundingClientRect().top));
  expect(chapters[1]).toBeGreaterThan(chapters[0]);
  await page.getByRole("button", {name: "Resume animations", exact: true}).click();
  await expect(page.locator(".draft-journey")).toHaveAttribute("data-story-motion", "true");
  await page.getByRole("link", {name: "Draft your XI", exact: true}).click();
  await expect(page).toHaveURL(/\/play$/);
});
