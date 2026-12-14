import { defineConfig } from "@playwright/test";
import { existsSync } from "node:fs";

const chromium = [
  process.env.PARTFLEET_BROWSER,
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
].find(candidate => candidate && existsSync(candidate));

const port = Number(process.env.PARTFLEET_TEST_PORT ?? 3060);
const databasePath = "var/browser-tests-" + port + ".sqlite";
const origin = "http://127.0.0.1:" + port;
export default defineConfig({
  testDir: "tests/browser",
  timeout: 60_000,
  workers: 1,
  use: {
    baseURL: origin,
    browserName: "chromium",
    launchOptions: chromium ? { executablePath: chromium } : undefined,
  },
  webServer: {
    command: (process.env.PARTFLEET_TEST_BUILD === "1" ? "npm run start" : "npm run dev") + " -- --port " + port,
    url: origin,
    timeout: 90_000,
    reuseExistingServer: process.env.PARTFLEET_REUSE_TEST_SERVER === "1",
    env: {
      PARTFLEET_LOCAL: "1",
      PARTFLEET_ORIGIN: origin,
      PARTFLEET_DB_PATH: databasePath,
      NEXT_TELEMETRY_DISABLED: "1",
    },
  },
});



