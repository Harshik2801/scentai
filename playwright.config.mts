import { defineConfig, devices } from "@playwright/test";
import { applyTestEnv, assertTestDatabase } from "./scripts/test-db.mts";

// Playwright does not read .env files on its own. Load .env + .env.test into process.env
// (overriding), so the test files' Prisma calls and the web server below both use the
// separate *_test database. Stops here if it is not a test database.
const env = applyTestEnv();
assertTestDatabase(env.DATABASE_URL);
// A separate port so the tests never collide with `npm run dev` on 3000.
const PORT = 3100;

export default defineConfig({
  testDir: "./e2e",
  timeout: 45_000,
  expect: { timeout: 10_000 },
  // Tests share one PostgreSQL database and one server, so run them one at a time.
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [["list"]],
  outputDir: "test-results",
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    ...devices["Desktop Chrome"],
  },
  // Production build: faster and closer to what users get than the dev server.
  webServer: {
    // Prepare the test database first (migrations + seed), then build and serve.
    command: `npx tsx scripts/test-db.mts prepare && npm run build && npx next start -p ${PORT}`,
    url: `http://localhost:${PORT}`,
    // .env points AUTH_URL at the dev server (port 3000). Without this override, Auth.js
    // redirects (/admin gate, sign-out) leave the test server and only work by accident
    // when something else happens to be running on port 3000.
    env: { AUTH_URL: `http://localhost:${PORT}`, DATABASE_URL: env.DATABASE_URL },
    // Always start our own server: a server already on 3100 might use another database.
    reuseExistingServer: false,
    timeout: 240_000,
  },
});
