import { execFileSync } from "node:child_process";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";

const root = path.resolve(__dirname, "..");
const prismaCli = path.join(root, "node_modules", "prisma", "build", "index.js");

function runPrisma(args: string[]) {
  return execFileSync(process.execPath, [prismaCli, ...args], {
    cwd: root,
    encoding: "utf8",
    env: process.env,
  });
}

afterAll(async () => {
  await prisma.$disconnect();
});

describe("Prisma schema and migrations", () => {
  it("the schema is valid", () => {
    expect(runPrisma(["validate"])).toContain("is valid");
  });

  it("all migrations are applied to the database", () => {
    // `migrate status` exits non-zero when migrations are pending or failed.
    expect(runPrisma(["migrate", "status"])).toContain("Database schema is up to date");
  });

  it("every model's table exists and is queryable", async () => {
    await expect(
      Promise.all([
        prisma.user.count(),
        prisma.category.count(),
        prisma.product.count(),
        prisma.productImage.count(),
        prisma.review.count(),
        prisma.order.count(),
        prisma.orderItem.count(),
        prisma.featuredProduct.count(),
      ]),
    ).resolves.toHaveLength(8);
  });

  it("the seed created the expected catalogue and an admin", async () => {
    expect(await prisma.category.count()).toBe(5);
    expect(await prisma.product.count()).toBe(24);
    expect(await prisma.user.count({ where: { role: "ADMIN" } })).toBeGreaterThanOrEqual(1);
  });
});
