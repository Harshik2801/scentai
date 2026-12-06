import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { listProductReviewsForAdmin, listStoreReviewsForAdmin } from "@/lib/admin/reviews";
import { pageInfo, parsePageParam } from "@/lib/paging";
import { prisma } from "@/lib/prisma";

describe("parsePageParam", () => {
  it("accepts whole numbers of 1 or more and falls back to 1 for anything else", () => {
    expect(parsePageParam("3")).toBe(3);
    expect(parsePageParam(["4", "9"])).toBe(4);
    for (const bad of [undefined, "", "0", "-2", "abc", "2.5", "1e3", "3abc", " 3"]) {
      expect(parsePageParam(bad as string | undefined)).toBe(1);
    }
    expect(parsePageParam("99999999999")).toBe(100_000); // capped, never overflows
  });
});

describe("pageInfo", () => {
  it("computes pages, offsets and the shown range", () => {
    expect(pageInfo(1, 12)).toMatchObject({ pages: 3, page: 1, skip: 0, from: 1, to: 5 });
    expect(pageInfo(2, 12)).toMatchObject({ page: 2, skip: 5, from: 6, to: 10 });
    expect(pageInfo(3, 12)).toMatchObject({ page: 3, skip: 10, from: 11, to: 12 }); // partial last page
    expect(pageInfo(1, 5)).toMatchObject({ pages: 1, from: 1, to: 5 });
    expect(pageInfo(1, 6)).toMatchObject({ pages: 2 });
  });
  it("moves a page past the end back to the last page, and handles an empty list", () => {
    expect(pageInfo(99, 12)).toMatchObject({ page: 3, from: 11, to: 12 });
    expect(pageInfo(0, 12).page).toBe(1);
    expect(pageInfo(1, 0)).toMatchObject({ pages: 1, page: 1, skip: 0, from: 0, to: 0, total: 0 });
    expect(pageInfo(7, 0).page).toBe(1);
  });
});

describe("admin review lists are paged in the database", () => {
  const PREFIX = "vitest-paging-";
  const stamp = Date.now();
  let productId: string;

  beforeAll(async () => {
    const category = await prisma.category.findFirstOrThrow();
    productId = (
      await prisma.product.create({
        data: {
          slug: `${PREFIX}${stamp}`,
          name: "Paging Perfume",
          brand: "Test House",
          description: "Created by the paging tests.",
          notes: ["Rose"],
          sizeMl: 50,
          priceCents: 9_900,
          costCents: 3_000,
          stock: 1,
          genderOption: { connect: { slug: "unisex" } },
          category: { connect: { id: category.id } },
        },
        select: { id: true },
      })
    ).id;
    const base = Date.now() + 60_000 * 60; // newer than every seeded review
    await prisma.review.createMany({
      data: Array.from({ length: 12 }, (_, i) => ({
        productId,
        rating: 4,
        title: `${PREFIX}review ${String(i).padStart(2, "0")}`,
        body: "Paging test review.",
        authorName: "Pager",
        // pairs of reviews share one timestamp: the order must still be stable
        createdAt: new Date(base - Math.floor(i / 2) * 1000),
      })),
    });
    await prisma.storeReview.createMany({
      data: Array.from({ length: 7 }, (_, i) => ({
        rating: 5,
        title: `${PREFIX}store ${i}`,
        body: "Paging test.",
        authorName: "Pager",
        createdAt: new Date(base - i * 1000),
      })),
    });
  });
  afterAll(async () => {
    await prisma.storeReview.deleteMany({ where: { title: { startsWith: PREFIX } } });
    await prisma.product.deleteMany({ where: { slug: { startsWith: PREFIX } } }); // cascades to reviews
    await prisma.$disconnect();
  });

  it("returns 5 reviews per page and the total, newest first", async () => {
    const total = await prisma.review.count();
    const first = await listProductReviewsForAdmin(1);
    expect(first.rows).toHaveLength(5);
    expect(first.info).toMatchObject({ page: 1, total, from: 1, to: 5 });
    expect(first.info.pages).toBe(Math.ceil(total / 5));
    expect(first.rows.every((r) => r.title.startsWith(PREFIX))).toBe(true); // the newest 5 are ours
    const dates = first.rows.map((r) => r.createdAt.getTime());
    expect(dates).toEqual([...dates].sort((a, b) => b - a));
  });

  it("pages never repeat or skip a review, even with equal timestamps", async () => {
    const seen: string[] = [];
    for (const page of [1, 2, 3]) seen.push(...(await listProductReviewsForAdmin(page)).rows.map((r) => r.title));
    expect(new Set(seen).size).toBe(15);
    const ours = seen.filter((t) => t.startsWith(PREFIX));
    expect(ours).toHaveLength(12);
    expect(new Set(ours).size).toBe(12);
  });

  it("moves a page past the end to the last page, which may hold fewer than 5", async () => {
    const total = await prisma.review.count();
    const last = await listProductReviewsForAdmin(100_000);
    expect(last.info.page).toBe(last.info.pages);
    expect(last.rows).toHaveLength(total - (last.info.pages - 1) * 5);
    expect(last.rows.length).toBeGreaterThan(0);
  });

  it("pages store reviews the same way", async () => {
    const total = await prisma.storeReview.count();
    const p1 = await listStoreReviewsForAdmin(1);
    const p2 = await listStoreReviewsForAdmin(2);
    expect(p1.rows).toHaveLength(5);
    expect(p1.info.total).toBe(total);
    expect(p2.rows.length).toBeGreaterThan(0);
    expect(p1.rows.map((r) => r.id).filter((id) => p2.rows.some((r) => r.id === id))).toEqual([]);
  });
});
