import {defineConfig} from "@playwright/test";
import base from "./playwright.config";

// Keep the regular device and theme settings. Also run the laptop suite in Chromium.
const server = base.webServer!;
if (Array.isArray(server)) throw new Error("Expected the isolated NotOut server");
const baseURL = "http://127.0.0.1:3220";
const profiles = base.projects!.filter(project => project.testMatch === "**/devices.spec.ts");
const chromium = profiles.filter(project => project.use?.browserName === "firefox").map(project => ({
  ...project,
  name: project.name!.replace("laptop", "chromium"),
  use: {...project.use, browserName: "chromium" as const},
}));

export default defineConfig({
  ...base,
  webServer: {...server, command: "npm run start -- --hostname 127.0.0.1 --port 3220", url: baseURL},
  projects: [...profiles, ...chromium].map(project => ({
    ...project,
    testMatch: ["**/devices.spec.ts", "**/draft.e2e.spec.ts", "**/rankings.e2e.spec.ts",
      "**/tournament.e2e.spec.ts", "**/recovery.e2e.spec.ts", "**/accessibility.e2e.spec.ts"],
  })),
  use: {...base.use, baseURL, actionTimeout: 12000},
  timeout: 90000,
  outputDir: "test-results/expanded",
});
