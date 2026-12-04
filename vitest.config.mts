import path from "node:path";
import { defineConfig } from "vitest/config";
import { assertTestDatabase, testEnv } from "./scripts/test-db.mts";

// .env + .env.test (DATABASE_URL points at the separate *_test database).
const env = testEnv();
// Fail before any test runs if the URL is not a test database.
assertTestDatabase(env.DATABASE_URL);

export default defineConfig({
  // Same "@/..." import alias as tsconfig.json
  resolve: { alias: { "@": path.resolve(import.meta.dirname) } },
  test: {
    environment: "node",
    include: ["tests/**/*.test.{ts,tsx}"],
    testTimeout: 30_000,
    env,
    // Migrations + seed for the test database, once per run.
    globalSetup: ["./tests/global-setup.ts"],
    // Second guard inside every test worker, right before Prisma connects.
    setupFiles: ["./tests/setup-db-guard.ts"],
    // All files share one PostgreSQL database and some change stock/ratings,
    // so run files one at a time (tests restore what they change).
    fileParallelism: false,
  },
});
