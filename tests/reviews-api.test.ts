import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/auth", () => ({ auth: vi.fn() }));

import { auth } from "@/auth";
import { POST as postReview } from "@/app/api/products/[slug]/reviews/route";
import { getReviewEligibility } from "@/lib/reviews";
import { prisma } from "@/lib/prisma";
import { resetAllRateLimits } from "@/lib/rate-limit";

const PREFIX = "vitest-reviews-";
const mockedAuth = vi.mocked(auth as unknown as () => Promise<unknown>);

let buyer: { id: string; name: string };
let stranger: { id: string; name: string };
let product: { id: string; slug: string; rating: number };

const valid = { rating: 5, title: "Lovely scent", body: "Lasts all day and smells wonderful." };

function post(slug: string, body: unknown) {
  return postReview(
    new Request(`http://localhost/api/products/${slug}/reviews`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
    { params: Promise.resolve({ slug }) },
  );
}

const signInAs = (u: { id: string; name: string } | null) =>
  mockedAuth.mockResolvedValue(u ? { user: { ...u, role: "CUSTOMER" } } : null);

beforeAll(async () => {
  const stamp = Date.now();
  const mk = (tag: string, name: string) =>
    prisma.user.create({
      data: { email: `${PREFIX}${tag}-${stamp}@example.com`, passwordHash: "x", name },
      select: { id: true, name: true },
    });
  buyer = (await mk("buyer", "Rita Reviewer")) as { id: string; name: string };
  stranger = (await mk("stranger", "Sam Stranger")) as { id: string; name: string };
  product = await prisma.product.findFirstOrThrow({
    orderBy: { slug: "asc" },
    select: { id: true, slug: true, rating: true },
  });
  // The buyer has a PAID order containing the product.
  await prisma.order.create({
    data: {
      userId: buyer.id,
      status: "PAID",
      totalCents: 100,
      shipName: "Rita",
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
  signInAs(buyer);
});

afterAll(async () => {
  const users = { email: { startsWith: PREFIX } };
  await prisma.review.deleteMany({ where: { author: users } });
  await prisma.order.deleteMany({ where: { user: users } });
  await prisma.user.deleteMany({ where: users });
  await prisma.product.update({ where: { id: product.id }, data: { rating: product.rating } });
  await prisma.$disconnect();
});

describe("POST /api/products/[slug]/reviews", () => {
  it("rejects guests with 401", async () => {
    signInAs(null);
    expect((await post(product.slug, valid)).status).toBe(401);
  });

  it("validates rating, title and body (400)", async () => {
    for (const bad of [
      { ...valid, rating: 0 },
      { ...valid, rating: 6 },
      { ...valid, rating: 4.5 },
      { ...valid, title: "ab" },
      { ...valid, body: "too short" },
      {},
    ]) {
      expect((await post(product.slug, bad)).status).toBe(400);
    }
  });

  it("returns 404 for an unknown product", async () => {
    expect((await post("no-such-perfume", valid)).status).toBe(404);
  });

  it("returns 403 when the user has not bought the product", async () => {
    signInAs(stranger);
    const res = await post(product.slug, valid);
    expect(res.status).toBe(403);
    expect(await getReviewEligibility(stranger.id, product.id)).toEqual({
      status: "not-purchased",
    });
  });

  it("saves a buyer's review with the session user as author and updates the rating", async () => {
    expect(await getReviewEligibility(buyer.id, product.id)).toEqual({ status: "can-review" });

    // authorId in the body must be ignored: the author always comes from the session.
    const res = await post(product.slug, { ...valid, authorId: stranger.id });
    expect(res.status).toBe(201);

    const review = await prisma.review.findUniqueOrThrow({
      where: { productId_authorId: { productId: product.id, authorId: buyer.id } },
    });
    expect(review).toMatchObject({ rating: 5, title: valid.title, authorName: buyer.name });

    const agg = await prisma.review.aggregate({
      where: { productId: product.id },
      _avg: { rating: true },
    });
    const updated = await prisma.product.findUniqueOrThrow({ where: { id: product.id } });
    expect(updated.rating).toBe(Math.round(agg._avg.rating! * 10) / 10);
  });

  it("allows only one review per user per product (409)", async () => {
    const res = await post(product.slug, { ...valid, title: "Second try" });
    expect(res.status).toBe(409);
    expect(await getReviewEligibility(buyer.id, product.id)).toEqual({
      status: "already-reviewed",
    });
    expect(
      await prisma.review.count({ where: { productId: product.id, authorId: buyer.id } }),
    ).toBe(1);
  });
});

describe("eligibility", () => {
  it("reports signed-out when there is no user", async () => {
    expect(await getReviewEligibility(undefined, "any")).toEqual({ status: "signed-out" });
  });
});
