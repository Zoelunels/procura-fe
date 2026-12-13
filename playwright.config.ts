import { defineConfig, devices } from "@playwright/test";

/**
 * E2E tests run the real frontend against a real procura-be API (no mocks).
 * Start the API first (see TESTING.md), then: bun run e2e
 *
 * E2E_API_URL      API base URL (default http://localhost:8080)
 * PW_CHANNEL       optional browser channel, e.g. "msedge" or "chrome" to use an installed browser
 */
const API_URL = process.env.E2E_API_URL ?? "http://localhost:8080";

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  timeout: 60_000,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: "http://localhost:5173",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    viewport: { width: 1360, height: 860 },
  },
  projects: [
    {
      name: "desktop",
      use: { ...devices["Desktop Chrome"], viewport: { width: 1360, height: 860 }, channel: process.env.PW_CHANNEL || undefined },
    },
  ],
  webServer: {
    command: "bun run dev",
    url: "http://localhost:5173",
    reuseExistingServer: !process.env.CI,
    env: { VITE_API_URL: API_URL },
    timeout: 60_000,
  },
});
