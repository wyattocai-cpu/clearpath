import { defineConfig, devices } from "@playwright/test";

/**
 * End-to-end tests, one spec per role (e2e/roles/*.spec.ts).
 *
 * The suite is read-only: it signs in as each demo account and checks what that role can see
 * and which actions it is offered, without moving any asset through the workflow. That makes
 * it safe to run against the shared demo database that .env.local points at.
 *
 *   npm run test:e2e                 # starts `next dev` if nothing is on :3000
 *   E2E_BASE_URL=https://… npm run test:e2e   # against a deployed build
 */
const baseURL = process.env.E2E_BASE_URL ?? "http://localhost:3000";

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  reporter: process.env.CI ? "github" : "list",
  // Dev-mode first compiles are slow; give them room.
  timeout: 60_000,
  expect: { timeout: 15_000 },
  use: {
    baseURL,
    trace: "retain-on-failure",
  },
  projects: [
    { name: "setup", testMatch: /auth\.setup\.ts/ },
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
      dependencies: ["setup"],
    },
  ],
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : {
        command: "npm run dev",
        url: baseURL,
        reuseExistingServer: true,
        timeout: 120_000,
      },
});
