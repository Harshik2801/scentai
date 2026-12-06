/**
 * Delete uploaded product photos that no product uses (left behind when an admin uploads a photo
 * and never saves the form).
 *
 *   npm run uploads:cleanup                  delete unused photos older than 24 hours
 *   npm run uploads:cleanup -- --dry-run     only list what would be deleted
 *   npm run uploads:cleanup -- --older-than-hours 1
 *
 * Uses the storage driver from .env (STORAGE_DRIVER, UPLOAD_DIR or the S3_* settings).
 */
import { prisma } from "../lib/prisma";
import { sweepOrphanUploads } from "../lib/upload-cleanup";

const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");
const hoursIndex = args.indexOf("--older-than-hours");
const hours = hoursIndex >= 0 ? Number(args[hoursIndex + 1]) : 24;
if (!Number.isFinite(hours) || hours < 0) {
  console.error("--older-than-hours needs a number of hours (0 or more).");
  process.exit(1);
}

try {
  const result = await sweepOrphanUploads({ olderThanMs: hours * 3_600_000, dryRun });
  console.log(
    `${dryRun ? "[dry run] " : ""}checked ${result.checked} stored photos: ${result.used} in use, ` +
      `${result.tooNew} too new to remove (under ${hours} h), ${result.deleted.length} ${dryRun ? "would be " : ""}deleted.`,
  );
  for (const name of result.deleted) console.log(`  ${dryRun ? "would delete" : "deleted"} ${name}`);
} finally {
  await prisma.$disconnect();
}
