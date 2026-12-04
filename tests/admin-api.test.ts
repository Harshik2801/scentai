import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/auth", () => ({ auth: vi.fn() }));

import { auth } from "@/auth";
import { POST as createProductRoute } from "@/app/api/admin/products/route";
import {
  DELETE as deleteProductRoute,
  PATCH as patchProductRoute,
} from "@/app/api/admin/products/[id]/route";
import { PATCH as patchOrderRoute } from "@/app/api/admin/orders/[id]/route";
import { DELETE as deleteReviewRoute } from "@/app/api/admin/reviews/[id]/route";
import { DELETE as deleteStoreReviewRoute } from "@/app/api/admin/store-reviews/[id]/route";
import { POST as addFeaturedRoute, PUT as reorderFeaturedRoute } from "@/app/api/admin/featured/route";
import {
  DELETE as removeFeaturedRoute,
  PATCH as patchFeaturedRoute,
} from "@/app/api/admin/featured/[id]/route";
import { getDashboardStats } from "@/lib/admin/stats";
import { canTransition } from "@/lib/admin/orders";
import { resetAllRateLimits } from "@/lib/rate-limit";
import { prisma } from "@/lib/prisma";

const PREFIX = "vitest-admin-";
const stamp = Date.now();
const mockedAuth = vi.mocked(auth as unknown as () => Promise<unknown>);

let admin: { id: string };
let customer: { id: string };
let fakeAdmin: { id: string }; // JWT says ADMIN, database says CUSTOMER
let categoryId: string;
let soldProduct: { id: string; stock: number; rating: number };

const as = (u: { id: string } | null, role = "ADMIN") =>
  mockedAuth.mockResolvedValue(u ? { user: { id: u.id, name: "T", role } } : null);

const req = (method: string, body?: unknown) =>
  new Request("http://localhost/api/admin/x", {
    method,
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
const body = async (res: Response) => (await res.json()) as Record<string, unknown>;

const validProduct = (slug: string) => ({
  name: "Vitest Velvet",
  slug,
  brand: "Test House",
  description: "A perfume created by the admin API tests.",
  notes: ["Rose", "Musk"],
  sizeMl: 50,
  priceCents: 9900,
  costCents: 3000,
  stock: 7,
  gender: "unisex",
  categoryId,
  images: [{ url: "https://picsum.photos/seed/vitest/800/1000" }],
});

async function makeOrder(status: "PAID" | "SHIPPED", quantity = 2) {
  return prisma.order.create({
    data: {
      userId: customer.id,
      status,
      totalCents: 100 * quantity,
      shipName: "C",
      shipLine1: "1 St",
      shipCity: "T",
      shipPostalCode: "12345",
      shipCountry: "L",
      items: { create: { productId: soldProduct.id, quantity, priceCents: 100 } },
    },
  });
}

const stockOf = async (id: string) =>
  (await prisma.product.findUniqueOrThrow({ where: { id } })).stock;

beforeAll(async () => {
  const mk = (tag: string, role: "ADMIN" | "CUSTOMER") =>
    prisma.user.create({
      data: { email: `${PREFIX}${tag}-${stamp}@example.com`, passwordHash: "x", role },
      select: { id: true },
    });
  admin = await mk("admin", "ADMIN");
  customer = await mk("customer", "CUSTOMER");
  fakeAdmin = await mk("fake", "CUSTOMER");
  categoryId = (await prisma.category.findFirstOrThrow()).id;
  soldProduct = await prisma.product.findFirstOrThrow({
    where: { stock: { gte: 5 } },
    orderBy: { slug: "asc" },
    select: { id: true, stock: true, rating: true },
  });
});

beforeEach(() => {
  resetAllRateLimits();
  as(admin);
});

afterAll(async () => {
  const users = { email: { startsWith: PREFIX } };
  await prisma.order.deleteMany({ where: { user: users } });
  await prisma.product.deleteMany({ where: { slug: { startsWith: PREFIX } } });
  await prisma.review.deleteMany({ where: { title: { startsWith: PREFIX } } });
  await prisma.storeReview.deleteMany({ where: { title: { startsWith: PREFIX } } });
  await prisma.user.deleteMany({ where: users });
  await prisma.product.update({
    where: { id: soldProduct.id },
    data: { stock: soldProduct.stock, rating: soldProduct.rating },
  });
  await prisma.$disconnect();
});

describe("only admins get in", () => {
  const calls: [string, () => Promise<Response>][] = [
    ["create product", () => createProductRoute(req("POST", {}))],
    ["update product", () => patchProductRoute(req("PATCH", { stock: 1 }), ctx("x"))],
    ["delete product", () => deleteProductRoute(req("DELETE"), ctx("x"))],
    ["order status", () => patchOrderRoute(req("PATCH", { status: "SHIPPED" }), ctx("x"))],
    ["delete review", () => deleteReviewRoute(req("DELETE"), ctx("x"))],
    ["delete store review", () => deleteStoreReviewRoute(req("DELETE"), ctx("x"))],
    ["add featured", () => addFeaturedRoute(req("POST", {}))],
    ["reorder featured", () => reorderFeaturedRoute(req("PUT", { ids: ["x"] }))],
    ["update featured", () => patchFeaturedRoute(req("PATCH", { tag: "NEW_LAUNCH" }), ctx("x"))],
    ["remove featured", () => removeFeaturedRoute(req("DELETE"), ctx("x"))],
  ];

  it.each(calls)("%s: 401 for guests, 403 for customers", async (_name, call) => {
    as(null);
    expect((await call()).status).toBe(401);
    as(customer, "CUSTOMER");
    expect((await call()).status).toBe(403);
  });

  it("403 when the session says ADMIN but the database says CUSTOMER (demoted admin)", async () => {
    as(fakeAdmin, "ADMIN");
    const res = await patchProductRoute(req("PATCH", { stock: 1 }), ctx(soldProduct.id));
    expect(res.status).toBe(403);
    expect(await stockOf(soldProduct.id)).toBe(soldProduct.stock);
  });
});

describe("products", () => {
  it("creates a perfume (201) that the storefront can load", async () => {
    const slug = `${PREFIX}create-${stamp}`;
    const res = await createProductRoute(req("POST", validProduct(slug)));
    expect(res.status).toBe(201);
    const row = await prisma.product.findUniqueOrThrow({ where: { slug }, include: { images: true } });
    expect(row).toMatchObject({ priceCents: 9900, stock: 7, rating: 0, notes: ["Rose", "Musk"] });
    expect(row.images).toHaveLength(1);
  });

  it("rejects invalid input with 400 (bad slug, negative stock, foreign image host, unknown category)", async () => {
    const slug = `${PREFIX}bad-${stamp}`;
    for (const bad of [
      { ...validProduct(slug), slug: "Not A Slug!" },
      { ...validProduct(slug), stock: -1 },
      { ...validProduct(slug), priceCents: 12.5 },
      { ...validProduct(slug), images: [{ url: "https://evil.example/x.jpg" }] },
      { ...validProduct(slug), images: [{ url: "http://picsum.photos/x" }] },
      { ...validProduct(slug), categoryId: "no-such-category" },
      { ...validProduct(slug), notes: [] },
    ]) {
      expect((await createProductRoute(req("POST", bad))).status).toBe(400);
    }
    expect(await prisma.product.count({ where: { slug } })).toBe(0);
  });

  it("returns 409 for a slug that is already taken", async () => {
    const slug = `${PREFIX}dup-${stamp}`;
    expect((await createProductRoute(req("POST", validProduct(slug)))).status).toBe(201);
    const res = await createProductRoute(req("POST", validProduct(slug)));
    expect(res.status).toBe(409);
    expect((await body(res)).error).toMatch(/slug/);
  });

  it("PATCH updates only the fields sent, and replaces images when given", async () => {
    const slug = `${PREFIX}patch-${stamp}`;
    await createProductRoute(req("POST", validProduct(slug)));
    const { id } = await prisma.product.findUniqueOrThrow({ where: { slug } });

    expect((await patchProductRoute(req("PATCH", { stock: 42 }), ctx(id))).status).toBe(200);
    let row = await prisma.product.findUniqueOrThrow({ where: { id }, include: { images: true } });
    expect(row).toMatchObject({ stock: 42, priceCents: 9900, name: "Vitest Velvet" });

    const images = [
      { url: "https://picsum.photos/seed/a/800/1000" },
      { url: "https://fastly.picsum.photos/seed/b/800/1000" },
    ];
    await patchProductRoute(req("PATCH", { name: "Renamed", images }), ctx(id));
    row = await prisma.product.findUniqueOrThrow({ where: { id }, include: { images: true } });
    expect(row.name).toBe("Renamed");
    expect(row.images.map((i) => i.url).sort()).toEqual(images.map((i) => i.url).sort());
  });

  it("PATCH: 400 for an empty body, 404 for an unknown id", async () => {
    expect((await patchProductRoute(req("PATCH", {}), ctx(soldProduct.id))).status).toBe(400);
    expect((await patchProductRoute(req("PATCH", { stock: 1 }), ctx("nope"))).status).toBe(404);
  });

  it("deletes a perfume that was never ordered", async () => {
    const slug = `${PREFIX}delete-${stamp}`;
    await createProductRoute(req("POST", validProduct(slug)));
    const { id } = await prisma.product.findUniqueOrThrow({ where: { slug } });
    expect((await deleteProductRoute(req("DELETE"), ctx(id))).status).toBe(200);
    expect(await prisma.product.findUnique({ where: { id } })).toBeNull();
    expect((await deleteProductRoute(req("DELETE"), ctx(id))).status).toBe(404);
  });

  it("refuses (409) to delete a perfume that appears in an order", async () => {
    await makeOrder("PAID", 1);
    const res = await deleteProductRoute(req("DELETE"), ctx(soldProduct.id));
    expect(res.status).toBe(409);
    expect((await body(res)).error).toMatch(/stock to 0/);
    expect(await prisma.product.findUnique({ where: { id: soldProduct.id } })).not.toBeNull();
  });
});

describe("orders", () => {
  it("allows only forward moves; delivered and cancelled are final", () => {
    expect(canTransition("PAID", "SHIPPED")).toBe(true);
    expect(canTransition("SHIPPED", "DELIVERED")).toBe(true);
    expect(canTransition("PAID", "CANCELLED")).toBe(true);
    expect(canTransition("SHIPPED", "PAID")).toBe(false);
    expect(canTransition("SHIPPED", "CANCELLED")).toBe(false);
    expect(canTransition("DELIVERED", "CANCELLED")).toBe(false);
    expect(canTransition("CANCELLED", "PAID")).toBe(false);
  });

  it("PAID to SHIPPED to DELIVERED, then nothing else (409)", async () => {
    const order = await makeOrder("PAID");
    const patch = (status: string) => patchOrderRoute(req("PATCH", { status }), ctx(order.id));
    expect((await patch("SHIPPED")).status).toBe(200);
    expect((await patch("PAID")).status).toBe(409);
    expect((await patch("CANCELLED")).status).toBe(409);
    expect((await patch("DELIVERED")).status).toBe(200);
    expect((await patch("CANCELLED")).status).toBe(409);
    expect((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe(
      "DELIVERED",
    );
  });

  it("cancelling puts the stock back exactly once", async () => {
    const order = await makeOrder("PAID", 3);
    const before = await stockOf(soldProduct.id);
    const cancel = () => patchOrderRoute(req("PATCH", { status: "CANCELLED" }), ctx(order.id));

    // Two admins clicking at once: one wins, the other gets 409, stock rises by 3 only.
    const statuses = (await Promise.all([cancel(), cancel()])).map((r) => r.status).sort();
    expect(statuses).toEqual([200, 409]);
    expect(await stockOf(soldProduct.id)).toBe(before + 3);
  });

  it("400 for an unknown status, 404 for an unknown order", async () => {
    const order = await makeOrder("PAID");
    expect((await patchOrderRoute(req("PATCH", { status: "LOST" }), ctx(order.id))).status).toBe(400);
    expect((await patchOrderRoute(req("PATCH", { status: "SHIPPED" }), ctx("nope"))).status).toBe(404);
  });
});

describe("review moderation", () => {
  it("deleting a perfume review recalculates the perfume's rating", async () => {
    const productId = soldProduct.id;
    const created = await prisma.review.create({
      data: { productId, rating: 1, title: `${PREFIX}spam`, body: "Spam review to delete." },
    });
    const res = await deleteReviewRoute(req("DELETE"), ctx(created.id));
    expect(res.status).toBe(200);
    expect(await prisma.review.findUnique({ where: { id: created.id } })).toBeNull();

    const agg = await prisma.review.aggregate({ where: { productId }, _avg: { rating: true } });
    const expected = Math.round((agg._avg.rating ?? 0) * 10) / 10;
    expect((await body(res)).rating).toBe(expected);
    expect((await prisma.product.findUniqueOrThrow({ where: { id: productId } })).rating).toBe(expected);
    expect((await deleteReviewRoute(req("DELETE"), ctx(created.id))).status).toBe(404);
  });

  it("deletes a store review (404 the second time)", async () => {
    const created = await prisma.storeReview.create({
      data: { rating: 2, title: `${PREFIX}store`, body: "Store review to delete." },
    });
    expect((await deleteStoreReviewRoute(req("DELETE"), ctx(created.id))).status).toBe(200);
    expect((await deleteStoreReviewRoute(req("DELETE"), ctx(created.id))).status).toBe(404);
  });
});

describe("featured carousel", () => {
  it("adds (end of list), rejects duplicates, edits, reorders and removes", async () => {
    const original = await prisma.featuredProduct.findMany({ orderBy: { position: "asc" } });
    const candidate = await prisma.product.findFirstOrThrow({
      where: { featured: null },
      select: { id: true },
    });
    const colors = { colorFrom: "#111111", colorTo: "#222222", glow: "#333333" };
    try {
      const add = await addFeaturedRoute(
        req("POST", { productId: candidate.id, tag: "NEW_LAUNCH", ...colors }),
      );
      expect(add.status).toBe(201);
      const addedId = ((await body(add)).featured as { id: string }).id;
      const rows = await prisma.featuredProduct.findMany({ orderBy: { position: "asc" } });
      expect(rows.at(-1)?.id).toBe(addedId);

      const dup = await addFeaturedRoute(
        req("POST", { productId: candidate.id, tag: "NEW_LAUNCH", ...colors }),
      );
      expect(dup.status).toBe(409);
      expect(
        (await addFeaturedRoute(req("POST", { productId: candidate.id, tag: "X", ...colors }))).status,
      ).toBe(400);
      expect(
        (await patchFeaturedRoute(req("PATCH", { glow: "red" }), ctx(addedId))).status,
      ).toBe(400);

      expect(
        (await patchFeaturedRoute(req("PATCH", { tag: "BEST_SELLER", glow: "#abcdef" }), ctx(addedId)))
          .status,
      ).toBe(200);
      expect(await prisma.featuredProduct.findUniqueOrThrow({ where: { id: addedId } })).toMatchObject({
        tag: "BEST_SELLER",
        glow: "#abcdef",
        colorFrom: "#111111",
      });

      // Move the new row to the front.
      const ids = [addedId, ...rows.filter((r) => r.id !== addedId).map((r) => r.id)];
      expect((await reorderFeaturedRoute(req("PUT", { ids }))).status).toBe(200);
      const first = await prisma.featuredProduct.findFirstOrThrow({ orderBy: { position: "asc" } });
      expect(first.id).toBe(addedId);

      // A stale or partial list is rejected.
      expect((await reorderFeaturedRoute(req("PUT", { ids: ids.slice(1) }))).status).toBe(409);
      expect((await reorderFeaturedRoute(req("PUT", { ids: [ids[0], ids[0]] }))).status).toBe(409);

      expect((await removeFeaturedRoute(req("DELETE"), ctx(addedId))).status).toBe(200);
      expect((await removeFeaturedRoute(req("DELETE"), ctx(addedId))).status).toBe(404);
    } finally {
      // Restore the seeded carousel exactly (other tests rely on its order).
      await prisma.featuredProduct.deleteMany({ where: { id: { notIn: original.map((r) => r.id) } } });
      for (const r of original) {
        await prisma.featuredProduct.update({ where: { id: r.id }, data: { position: r.position } });
      }
    }
  });
});

describe("dashboard stats", () => {
  it("revenue counts PAID, SHIPPED and DELIVERED orders only; status counts add up", async () => {
    const paid = await makeOrder("PAID", 1);
    const cancelled = await makeOrder("PAID", 1);
    await prisma.order.update({ where: { id: cancelled.id }, data: { status: "CANCELLED" } });

    const s = await getDashboardStats();
    const agg = await prisma.order.aggregate({
      where: { status: { in: ["PAID", "SHIPPED", "DELIVERED"] } },
      _sum: { totalCents: true },
    });
    expect(s.revenueCents).toBe(agg._sum.totalCents ?? 0);
    expect(s.orderCount).toBe(await prisma.order.count());
    expect(Object.values(s.ordersByStatus).reduce((a, b) => a + (b ?? 0), 0)).toBe(s.orderCount);
    expect(s.ordersByStatus.CANCELLED).toBeGreaterThanOrEqual(1);
    expect(s.latest.some((o) => o.id === paid.id)).toBe(true);
    expect(s.lowStock.every((p) => p.stock <= 5)).toBe(true);
  });
});
