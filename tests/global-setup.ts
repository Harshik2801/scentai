import { prepareTestDatabase } from "../scripts/test-db.mts";

/** Runs once before all Vitest files: migrate + seed the *_test database. */
export default function setup() {
  prepareTestDatabase();
}
