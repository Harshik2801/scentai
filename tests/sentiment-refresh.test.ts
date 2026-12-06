import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/auth", () => ({ auth: vi.fn() }));

import { auth } from "@/auth";
import { POST as createReviewRoute } from "@/app/api/products/[slug]/reviews/route";
import { DELETE as deleteReviewRoute } from "@/app/api/admin/reviews/[id]/route";
import { refreshSentiment, refreshSentimentInBackground } from "@/lib/sentiment-refresh";
import { resetAllRateLimits } from "@/lib/rate-limit";
import { prisma } from "@/lib/prisma";

const PREFIX = "vitest-autosent-";
const stamp = Date.now();
const mockedAuth = vi.mocked(auth as unknown as () => Promise<unknown>);
let buyer: { id: string; name: string };
let admin: { id: string };
let product: { id: string; slug: string };

const as = (u: { id: string; name?: string } | null, role = "CUSTOMER") =>
  mockedAuth.mockResolvedValue(u ? { user: { id: u.id, name: u.name ?? "T", role } } : null);

const aiAnswer = (summary: string) => ({
  summary,
  sentimentBreakdown: { positive: 1, negative: 0, mixed: 0 },
  issues: [],
  reviewAnalyses: [],
});

function stubAi(impl: (url: string, init: RequestInit) => Promise<Response>) {
  const fn = vi.fn(impl);
  vi.stubGlobal("fetch", fn);
  return fn;
}

const postReview = (title: string) =>
  createReviewRoute(
    new Request("http://localhost/api/products/x/reviews", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ rating: 5, title, body: "Written by the automatic refresh test." }),
    }),
    { params: Promise.resolve({ slug: product.slug }) },
  );

const summaryNow = async () => (await prisma.productSentiment.findUnique({ where: { productId: product.id } }))?.summary;

beforeAll(async () => {
  const mk = (tag: string, role: "ADMIN" | "CUSTOMER") =>
    prisma.user.create({
      data: { email: `${PREFIX}${tag}-${stamp}@example.com`, passwordHash: "x", role, name: tag },
      select: { id: true, name: true },
    });
  buyer = (await mk("buyer", "CUSTOMER")) as { id: string; name: string };
  admin = await mk("admin", "ADMIN");
  const category = await prisma.category.findFirstOrThrow();
  product = await prisma.product.create({
    data: {
      slug: `${PREFIX}p-${stamp}`,
      name: "Auto Refresh Perfume",
      brand: "Test House",
      description: "Created by the automatic sentiment refresh tests.",
      notes: ["Rose"],
      sizeMl: 50,
      priceCents: 9_900,
      costCents: 3_000,
      stock: 5,
      genderOption: { connect: { slug: "unisex" } },
      category: { connect: { id: category.id } },
    },
    select: { id: true, slug: true },
  });
  // The buyer has bought it, so they may review it.
  await prisma.order.create({
    data: {
      userId: buyer.id,
      status: "PAID",
      totalCents: 9_900,
      shipName: "T",
      shipLine1: "1 St",
      shipCity: "T",
      shipPostalCode: "12345",
      shipCountry: "L",
      items: { create: { productId: product.id, quantity: 1, priceCents: 9_900 } },
    },
  });
});
beforeEach(async () => {
  resetAllRateLimits();
  process.env.SENTIMENT_AUTO_REFRESH = "on";
  await prisma.review.deleteMany({ where: { productId: product.id } });
  await prisma.productSentiment.deleteMany({ where: { productId: product.id } });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
afterAll(async () => {
  process.env.SENTIMENT_AUTO_REFRESH = "off";
  await prisma.order.deleteMany({ where: { user: { email: { startsWith: PREFIX } } } });
  await prisma.product.deleteMany({ where: { slug: { startsWith: PREFIX } } });
  await prisma.user.deleteMany({ where: { email: { startsWith: PREFIX } } });
  await prisma.$disconnect();
});

describe("automatic sentiment refresh", () => {
  it("analyses a perfume after a customer posts a review, without making them wait", async () => {
    as(buyer);
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const fn = stubAi(async () => {
      await gate; // the AI is slow: the review request must not wait for it
      return Response.json(aiAnswer("Fresh summary after the new review."));
    });

    const res = await postReview("Lovely");
    expect(res.status).toBe(201);
    expect(await summaryNow()).toBeUndefined(); // the response came back before the AI answered

    release();
    await vi.waitFor(async () => expect(await summaryNow()).toBe("Fresh summary after the new review."));
    const sent = JSON.parse(String(fn.mock.calls[0][1].body)) as { reviews: { title: string }[] };
    expect(sent.reviews.map((r) => r.title)).toEqual(["Lovely"]); // the new review is in the batch
  });

  it("re-analyses after an admin deletes a review", async () => {
    const kept = await prisma.review.create({
      data: { productId: product.id, rating: 4, title: "Keep", body: "Stays.", authorName: "A" },
    });
    const gone = await prisma.review.create({
      data: { productId: product.id, rating: 1, title: "Remove", body: "Spam.", authorName: "B" },
    });
    as(admin, "ADMIN");
    const fn = stubAi(async () => Response.json(aiAnswer("After the deletion.")));
    const res = await deleteReviewRoute(new Request("http://localhost/x", { method: "DELETE" }), {
      params: Promise.resolve({ id: gone.id }),
    });
    expect(res.status).toBe(200);
    await vi.waitFor(async () => expect(await summaryNow()).toBe("After the deletion."));
    const sent = JSON.parse(String(fn.mock.calls[0][1].body)) as { reviews: { id: string }[] };
    expect(sent.reviews.map((r) => r.id)).toEqual([kept.id]);
  });

  it("keeps the review and the old summary when the AI service is down", async () => {
    await prisma.productSentiment.create({
      data: {
        productId: product.id, summary: "Old summary.", positive: 0, negative: 0, mixed: 0,
        issues: [], reviewAnalyses: [], reviewCount: 0,
      },
    });
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    as(buyer);
    stubAi(async () => {
      throw new TypeError("fetch failed");
    });
    const res = await postReview("Still saved");
    expect(res.status).toBe(201);
    await vi.waitFor(() => expect(errors).toHaveBeenCalled());
    expect(await summaryNow()).toBe("Old summary."); // never wiped by a failed refresh
    expect(await prisma.review.count({ where: { productId: product.id } })).toBe(1);
  });

  it("does nothing when SENTIMENT_AUTO_REFRESH is off", async () => {
    process.env.SENTIMENT_AUTO_REFRESH = "off";
    as(buyer);
    const fn = stubAi(async () => Response.json(aiAnswer("Should not appear.")));
    expect((await postReview("Quiet")).status).toBe(201);
    await new Promise((r) => setTimeout(r, 150));
    expect(fn).not.toHaveBeenCalled();
    expect(await summaryNow()).toBeUndefined();
  });

  it("runs one analysis at a time per perfume and goes once more if reviews changed meanwhile", async () => {
    await prisma.review.create({
      data: { productId: product.id, rating: 5, title: "First", body: "One.", authorName: "A" },
    });
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    let calls = 0;
    stubAi(async () => {
      calls++;
      if (calls === 1) await gate;
      return Response.json(aiAnswer(`Run ${calls}.`));
    });

    const first = refreshSentiment(product.id);
    await vi.waitFor(() => expect(calls).toBe(1));
    await refreshSentiment(product.id); // arrives while the first is running: queued, not parallel
    await refreshSentiment(product.id); // many requests still mean just one extra pass
    expect(calls).toBe(1);
    release();
    await first;
    expect(calls).toBe(2);
    expect(await summaryNow()).toBe("Run 2.");
  });

  it("never throws into the caller, even outside a request", () => {
    stubAi(async () => Response.json(aiAnswer("x")));
    expect(() => refreshSentimentInBackground("does-not-exist")).not.toThrow();
  });
});
