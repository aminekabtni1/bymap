import { defineConfig } from "@playwright/test";
const browser = process.env["TEST_BROWSER"];
const engine =
  browser === "webkit" || browser === "firefox" ? browser : "chromium";
export default defineConfig({
  testDir: "tests",
  workers: 1,
  forbidOnly: !!process.env["CI"],
  reporter: process.env["CI"] ? "./tests/ci-reporter.ts" : "list",
  use: {
    baseURL: "http://localhost:4313",
    browserName: engine,
    channel:
      engine === "chromium"
        ? (process.env["BROWSER_CHANNEL"] ?? "chromium")
        : undefined,
    locale: "en-US",
    timezoneId: "UTC",
    deviceScaleFactor: 1,
    viewport: { width: 1440, height: 900 },
  },
  webServer: {
    command: "npm run dev -- --port 4313 --no-live-reload --no-hmr --no-watch",
    url: "http://localhost:4313/ui-preview",
    reuseExistingServer: false,
    timeout: 120000,
  },
});
