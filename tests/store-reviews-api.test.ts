import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/auth", () => ({ auth: vi.fn() }));

import { auth } from "@/auth";
import { POST as postStoreReview } from "@/app/api/store-reviews/route";
import {
  getStoreReviewEligibility,
  getStoreReviews,
  getStoreReviewSummary,
} from "@/lib/store-reviews";
import { storeReviews as samples } from "@/lib/data/store-reviews";
import { prisma } from "@/lib/prisma";
import { resetAllRateLimits } from "@/lib/rate-limit";

const PREFIX = "vitest-store-reviews-";
const mockedAuth = vi.mocked(auth as unknown as () => Promise<unknown>);

let customer: { id: string; name: string };
let browser: { id: string; name: string };

const valid = { rating: 4, title: "Fast delivery", body: "Arrived in two days and well packed." };

function post(body: unknown) {
  return postStoreReview(
    new Request("http://localhost/api/store-reviews", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  );
}

const signInAs = (u: { id: string; name: string } | null) =>
  mockedAuth.mockResolvedValue(u ? { user: { ...u, role: "CUSTOMER" } } : null);

beforeAll(async () => {
  const stamp = Date.now();
  const mk = async (tag: string, name: string) =>
    (await prisma.user.create({
      data: { email: `${PREFIX}${tag}-${stamp}@example.com`, passwordHash: "x", name },
      select: { id: true, name: true },
    })) as { id: string; name: string };
  customer = await mk("customer", "Carla Customer");
  browser = await mk("browser", "Ben Browser");

  const product = await prisma.product.findFirstOrThrow({ select: { id: true } });
  await prisma.order.create({
    data: {
      userId: customer.id,
      status: "PAID",
      totalCents: 100,
      shipName: "Carla",
      shipLine1: "1 Street",
      shipCity: "Town",
      shipPostalCode: "12345",
      shipCountry: "Land",
      items: { create: { productId: product.id, quantity: 1, priceCents: 100 } },
    },
  });
});

beforeEach(() => {
  resetAllRateLimits();
  signInAs(customer);
});

afterAll(async () => {
  const users = { email: { startsWith: PREFIX } };
  await prisma.storeReview.deleteMany({ where: { author: users } });
  await prisma.order.deleteMany({ where: { user: users } });
  await prisma.user.deleteMany({ where: users });
  await prisma.$disconnect();
});

describe("store reviews data", () => {
  it("the seeded sample reviews are in the database, newest first", async () => {
    const ids = new Set((await getStoreReviews()).map((r) => r.id));
    for (const s of samples) expect(ids.has(s.id)).toBe(true);
    const latest = await getStoreReviews(3);
    expect(latest).toHaveLength(3);
    const times = latest.map((r) => Date.parse(r.createdAt));
    expect([...times].sort((a, b) => b - a)).toEqual(times);
  });

  it("summary averages all store reviews", async () => {
    const rows = await prisma.storeReview.findMany({ select: { rating: true } });
    const avg = rows.reduce((s, r) => s + r.rating, 0) / rows.length;
    expect(await getStoreReviewSummary()).toEqual({
      average: Math.round(avg * 10) / 10,
      count: rows.length,
    });
  });
});

describe("POST /api/store-reviews", () => {
  it("rejects guests with 401", async () => {
    signInAs(null);
    expect((await post(valid)).status).toBe(401);
  });

  it("validates the body (400)", async () => {
    for (const bad of [{ ...valid, rating: 0 }, { ...valid, rating: 6 }, { ...valid, body: "" }]) {
      expect((await post(bad)).status).toBe(400);
    }
  });

  it("returns 403 for a user without a purchased order", async () => {
    signInAs(browser);
    expect((await post(valid)).status).toBe(403);
    expect(await getStoreReviewEligibility(browser.id)).toEqual({ status: "not-purchased" });
  });

  it("saves a customer's review with the session user as author", async () => {
    expect(await getStoreReviewEligibility(customer.id)).toEqual({ status: "can-review" });
    const res = await post({ ...valid, authorId: browser.id });
    expect(res.status).toBe(201);
    const row = await prisma.storeReview.findUniqueOrThrow({ where: { authorId: customer.id } });
    expect(row).toMatchObject({ rating: 4, title: valid.title, authorName: customer.name });
    // The newest review shows up first (that is what the footer displays).
    expect((await getStoreReviews(1))[0].id).toBe(row.id);
  });

  it("allows only one store review per user (409)", async () => {
    expect((await post({ ...valid, title: "Again" })).status).toBe(409);
    expect(await getStoreReviewEligibility(customer.id)).toEqual({
      status: "already-reviewed",
    });
    expect(await prisma.storeReview.count({ where: { authorId: customer.id } })).toBe(1);
  });
});
