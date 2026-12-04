import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { parseEnv } from "node:util";

/**
 * Separate test database (tests never touch the development data in .env).
 *
 *   npx tsx scripts/test-db.mts prepare   apply migrations + idempotent seed (runs before tests)
 *   npx tsx scripts/test-db.mts reset     drop everything, migrate, seed (clean slate)
 *
 * Also imported by vitest.config.mts, tests/setup-db-guard.ts and playwright.config.ts.
 */

const root = path.resolve(import.meta.dirname, "..");

function readEnvFile(file: string): Record<string, string> {
  const full = path.join(root, file);
  return existsSync(full) ? (parseEnv(readFileSync(full, "utf8")) as Record<string, string>) : {};
}

/**
 * Environment for tests: .env, then .env.test on top. Unlike process.loadEnvFile this
 * overrides values already set, so DATABASE_URL always comes from .env.test.
 */
export function testEnv(): Record<string, string> {
  const env = { ...readEnvFile(".env"), ...readEnvFile(".env.test") };
  if (!readEnvFile(".env.test").DATABASE_URL) {
    throw new Error(
      "No DATABASE_URL in .env.test. Copy .env.test.example to .env.test and fill it in.",
    );
  }
  return env;
}

/** Copy the test environment into process.env (overriding). */
export function applyTestEnv(): Record<string, string> {
  const env = testEnv();
  Object.assign(process.env, env);
  return env;
}

/**
 * Safety guard: refuse to run tests against anything but a *_test database, and never
 * against the development database from .env.
 */
export function assertTestDatabase(url: string | undefined = process.env.DATABASE_URL): string {
  if (!url) throw new Error("[test-db] DATABASE_URL is not set.");
  let name: string;
  try {
    name = decodeURIComponent(new URL(url).pathname.replace(/^\//, ""));
  } catch {
    throw new Error("[test-db] DATABASE_URL is not a valid URL.");
  }
  if (!name.endsWith("_test")) {
    throw new Error(
      `[test-db] Refusing to run: database "${name}" does not end in _test. ` +
        "Tests delete and change data; point .env.test at a test database.",
    );
  }
  const devUrl = readEnvFile(".env").DATABASE_URL;
  if (devUrl && devUrl === url) {
    throw new Error("[test-db] Refusing to run: .env.test uses the same database as .env.");
  }
  return name;
}

function run(args: string[], env: Record<string, string>) {
  execFileSync(process.execPath, args, {
    cwd: root,
    stdio: "inherit",
    env: { ...process.env, ...env },
  });
}

const prismaCli = path.join(root, "node_modules", "prisma", "build", "index.js");
const tsxCli = path.join(root, "node_modules", "tsx", "dist", "cli.mjs");

/** Create the database if missing, apply pending migrations, upsert the seed data. */
export function prepareTestDatabase() {
  const env = testEnv();
  const name = assertTestDatabase(env.DATABASE_URL);
  console.log(`[test-db] preparing "${name}"`);
  run([prismaCli, "migrate", "deploy"], env);
  run([tsxCli, path.join("prisma", "seed.ts")], env);
}

/** Drop all data and rebuild the test database from migrations + seed. */
export function resetTestDatabase() {
  const env = testEnv();
  const name = assertTestDatabase(env.DATABASE_URL);
  console.log(`[test-db] resetting "${name}" (all test data is deleted)`);
  // reset also runs the seed configured in package.json. --skip-generate: the Prisma
  // client does not depend on the database, and a running dev server locks its files.
  run([prismaCli, "migrate", "reset", "--force", "--skip-generate"], env);
}

// CLI entry: only when executed directly, not when imported by a config file.
const invokedDirectly = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename);
if (invokedDirectly) {
  const command = process.argv[2];
  if (command === "prepare") prepareTestDatabase();
  else if (command === "reset") resetTestDatabase();
  else {
    console.error("Usage: tsx scripts/test-db.mts <prepare|reset>");
    process.exit(1);
  }
}
