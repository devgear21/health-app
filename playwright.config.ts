import { defineConfig, devices } from "@playwright/test";

import { applyLocalTestEnv } from "./tests/helpers/local-env";

const baseURL = "http://127.0.0.1:3000";

// The test process and the web server share this environment. Auth URLs are forced to the
// browser's origin, because Better Auth rejects sign-ins from any other origin.
applyLocalTestEnv({
  baseUrl: baseURL,
  storageName: "health-app-e2e",
  authSecret: "browser-testing-secret-not-for-production-use",
  forced: { APP_BASE_URL: baseURL, BETTER_AUTH_URL: baseURL },
});

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: "list",
  use: {
    baseURL,
    trace: "retain-on-failure",
  },
  webServer: {
    command: "node scripts/start-e2e-server.mjs",
    url: "http://127.0.0.1:3000/sign-in",
    reuseExistingServer: true,
    timeout: 120_000,
  },
  projects: [
    { name: "desktop-chromium", use: { ...devices["Desktop Chrome"], channel: "chrome" } },
    { name: "mobile-chromium", use: { ...devices["iPhone 13"], browserName: "chromium", channel: "chrome" } },
  ],
});
