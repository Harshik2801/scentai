import { assertTestDatabase } from "../scripts/test-db.mts";

// Runs in each test worker before the test file is imported (so before Prisma connects).
assertTestDatabase(process.env.DATABASE_URL);
