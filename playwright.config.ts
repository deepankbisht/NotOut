import {randomUUID} from "node:crypto";
import {rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {defineConfig, devices} from "@playwright/test";

const database = join(tmpdir(), `100xcricket-test-${randomUUID()}.sqlite`);
const baseURL = "http://127.0.0.1:3210";
process.once("exit", () => {
  for (const suffix of ["", "-wal", "-shm"]) rmSync(database + suffix, {force: true});
});

export default defineConfig({
  testDir: "./tests",
  timeout: 60_000,
  workers: 1,
  use: {baseURL, trace: "retain-on-failure"},
  webServer: {
    command: "npm run start -- --hostname 127.0.0.1 --port 3210",
    url: baseURL,
    reuseExistingServer: false,
    env: {CRICKET_DB_PATH: database},
    gracefulShutdown: {signal: "SIGTERM", timeout: 1_000},
  },
  projects: [
    {name: "integration", testMatch: "**/*.integration.spec.ts"},
    {name: "e2e", testMatch: "**/*.e2e.spec.ts", use: {browserName: "chromium"}},
    {name: "android", testMatch: "**/devices.spec.ts", use: {...devices["Pixel 7"], browserName: "chromium"}},
    {name: "iphone", testMatch: "**/devices.spec.ts", use: {...devices["iPhone 13"], browserName: "webkit"}},
    {name: "laptop", testMatch: "**/devices.spec.ts", use: {browserName: "firefox", viewport: {width: 1366, height: 768}}},
    {name: "load", testMatch: "**/*.load.spec.ts"},
  ],
});
