import {expect, test} from "@playwright/test";
import {runServer} from "./standalone";

test("the Wi-Fi QR uses the current local address, even when the clipboard is blocked", async ({page}, info) => {
  await runServer(".next/standalone", info.outputPath("wifi.sqlite"), async (url) => {
    const external: string[] = [];
    page.on("request", (request) => {
      if (new URL(request.url()).origin !== url) external.push(request.url());
    });
    await page.addInitScript(() => Object.defineProperty(navigator, "clipboard", {value: undefined}));
    await page.setViewportSize({width: 320, height: 780});
    await page.goto(url);
    await page.getByRole("button", {name: "Share Wi-Fi link"}).click();
    const link = page.getByLabel("Wi-Fi game link");
    const qr = page.getByRole("img", {name: "Scan to open 100xCricket"});
    await expect(link).toHaveValue("http://192.168.1.42:3000/");
    await expect(qr).toBeVisible();
    const pixels = qr.locator("path").last();
    const initial = await pixels.getAttribute("d");
    expect(initial).toBeTruthy();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
    await page.route("**/api/wifi", (route) => route.fulfill({json: {origin: "http://192.168.1.43:3000"}}));
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await expect(link).toHaveValue("http://192.168.1.43:3000/");
    await expect(pixels).not.toHaveAttribute("d", initial!);
    await page.route("**/api/wifi", (route) => route.fulfill({status: 503}));
    await page.getByRole("button", {name: "Copy Wi-Fi link"}).click();
    await expect(page.getByText(/Wi-Fi sharing is unavailable/)).toBeVisible();
    await expect(link).toHaveCount(0);
    await expect(qr).toHaveCount(0);
    expect(external).toEqual([]);
  }, "wifi");
});
