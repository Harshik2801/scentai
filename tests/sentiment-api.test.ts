import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/auth", () => ({ auth: vi.fn() }));

import { auth } from "@/auth";
import { POST } from "@/app/api/admin/sentiment/route";
import { getInsights, getProductSentiment } from "@/lib/sentiment";
import { breakdownPercentages } from "@/lib/sentiment-types";
import { LIMITS, resetAllRateLimits } from "@/lib/rate-limit";
import { prisma } from "@/lib/prisma";

const PREFIX = "vitest-senti-";
const stamp = Date.now();
const mockedAuth = vi.mocked(auth as unknown as () => Promise<unknown>);
let admin: { id: string };
let customer: { id: string };
let withReviews: { id: string };
let noReviews: { id: string };

const as = (u: { id: string } | null, role = "ADMIN") =>
  mockedAuth.mockResolvedValue(u ? { user: { id: u.id, name: "T", role } } : null);

const post = (body: unknown) =>
  POST(
    new Request("http://localhost/api/admin/sentiment", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );

const reviewIds: string[] = [];
const aiReply = () => ({
  summary: "Customers like the scent but find it pricey.",
  sentimentBreakdown: { positive: 1, negative: 1, mixed: 1 },
  issues: [
    { issue: "price", count: 2, sentiment: "negative" },
    { issue: "scent", count: 1, sentiment: "positive" },
  ],
  reviewAnalyses: [
    {
      reviewId: reviewIds[0],
      sentiment: "positive",
      keyPoints: ["nice scent"],
      themes: [{ theme: "scent", sentiment: "positive" }],
    },
    { reviewId: reviewIds[1], sentiment: "negative", keyPoints: ["pricey"] },
    { reviewId: reviewIds[2], sentiment: "mixed", keyPoints: ["ok"] },
  ],
});

function stubAi(impl: (url: string, init: RequestInit) => Promise<Response>) {
  const fn = vi.fn(impl);
  vi.stubGlobal("fetch", fn);
  return fn;
}

async function makeProduct(tag: string) {
  const category = await prisma.category.findFirstOrThrow();
  return prisma.product.create({
    data: {
      slug: `${PREFIX}${tag}-${stamp}`,
      name: `Sentiment ${tag}`,
      brand: "Test House",
      description: "Created by the sentiment tests.",
      notes: ["Rose"],
      sizeMl: 50,
      priceCents: 9900,
      costCents: 3000,
      stock: 1,
      genderOption: { connect: { slug: "unisex" } },
      category: { connect: { id: category.id } },
    },
    select: { id: true },
  });
}

beforeAll(async () => {
  const mk = (tag: string, role: "ADMIN" | "CUSTOMER") =>
    prisma.user.create({
      data: { email: `${PREFIX}${tag}-${stamp}@example.com`, passwordHash: "x", role },
      select: { id: true },
    });
  admin = await mk("admin", "ADMIN");
  customer = await mk("customer", "CUSTOMER");
  withReviews = await makeProduct("with");
  noReviews = await makeProduct("none");
  const texts: [number, string, string][] = [
    [5, "Lovely", "Gorgeous scent, lasts all day."],
    [1, "Too dear", "Faded fast and far too expensive."],
    [3, "Fine", "Nice but weak and a bit pricey."],
  ];
  for (const [i, [rating, title, body]] of texts.entries()) {
    const r = await prisma.review.create({
      data: { productId: withReviews.id, rating, title, body, authorName: `T${i}` },
      select: { id: true },
    });
    reviewIds.push(r.id);
  }
});
beforeEach(() => {
  resetAllRateLimits();
  as(admin);
});
afterEach(() => vi.unstubAllGlobals());
afterAll(async () => {
  // Deleting the products removes their reviews and sentiment rows (cascade).
  await prisma.product.deleteMany({ where: { slug: { startsWith: PREFIX } } });
  await prisma.user.deleteMany({ where: { email: { startsWith: PREFIX } } });
  await prisma.$disconnect();
});

describe("POST /api/admin/sentiment", () => {
  it("sends the product's reviews to the AI service and stores the result", async () => {
    const fn = stubAi(async () => Response.json(aiReply()));
    const res = await post({ productId: withReviews.id });
    expect(res.status).toBe(200);

    const [url, init] = fn.mock.calls[0];
    expect(String(url)).toMatch(/\/ai\/sentiment$/);
    const sent = JSON.parse(String(init.body));
    expect(sent.productName).toBe("Sentiment with");
    expect(sent.reviews).toHaveLength(3);
    expect(sent.reviews[0]).toEqual(
      expect.objectContaining({ id: expect.any(String), rating: expect.any(Number), title: expect.any(String) }),
    );

    const stored = await getProductSentiment(withReviews.id);
    expect(stored?.summary).toMatch(/pricey/);
    expect(stored?.breakdown).toEqual({ positive: 1, negative: 1, mixed: 1 });
    expect(stored?.issues[0]).toEqual({ issue: "price", count: 2, sentiment: "negative" });
    expect(stored?.reviewAnalyses).toHaveLength(3);
    expect(stored?.reviewAnalyses[0].themes).toEqual([{ theme: "scent", sentiment: "positive" }]);
    expect(stored?.reviewAnalyses[1].themes).toEqual([]); // older/absent themes default to none
    expect(stored?.reviewCount).toBe(3);
  });

  it("running it again replaces the stored result (one row per product)", async () => {
    stubAi(async () => Response.json({ ...aiReply(), summary: "Second run." }));
    expect((await post({ productId: withReviews.id })).status).toBe(200);
    expect((await getProductSentiment(withReviews.id))?.summary).toBe("Second run.");
    expect(await prisma.productSentiment.count({ where: { productId: withReviews.id } })).toBe(1);
  });

  it("handles a product without reviews (empty state, no crash)", async () => {
    const empty = {
      summary: "No reviews yet.",
      sentimentBreakdown: { positive: 0, negative: 0, mixed: 0 },
      issues: [],
      reviewAnalyses: [],
    };
    const fn = stubAi(async () => Response.json(empty));
    const res = await post({ productId: noReviews.id });
    expect(res.status).toBe(200);
    expect(JSON.parse(String(fn.mock.calls[0][1].body)).reviews).toEqual([]);
    const stored = await getProductSentiment(noReviews.id);
    expect(stored?.reviewCount).toBe(0);
    expect(stored?.breakdown).toEqual({ positive: 0, negative: 0, mixed: 0 });
  });

  it("is admin only and does not call the AI for anyone else", async () => {
    const fn = stubAi(async () => Response.json(aiReply()));
    as(null);
    expect((await post({ productId: withReviews.id })).status).toBe(401);
    as(customer, "CUSTOMER");
    expect((await post({ productId: withReviews.id })).status).toBe(403);
    expect(fn).not.toHaveBeenCalled();
  });

  it("rejects bad input and unknown perfumes", async () => {
    const fn = stubAi(async () => Response.json(aiReply()));
    expect((await post("not json")).status).toBe(400);
    expect((await post({})).status).toBe(400);
    expect((await post({ productId: "nope" })).status).toBe(404);
    expect(fn).not.toHaveBeenCalled();
  });

  it("returns 503 when the AI service is down and 502 for AI failures", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    stubAi(async () => {
      throw new TypeError("fetch failed");
    });
    expect((await post({ productId: withReviews.id })).status).toBe(503);

    stubAi(async () => Response.json({ error: "OpenAI request failed: X" }, { status: 502 }));
    const res = await post({ productId: withReviews.id });
    expect(res.status).toBe(502);
    expect(JSON.stringify(await res.json())).not.toContain("OpenAI");

    stubAi(async () => Response.json({ unexpected: true }));
    expect((await post({ productId: withReviews.id })).status).toBe(502);
  });

  it("failed runs keep the previous stored result", async () => {
    stubAi(async () => Response.json({ ...aiReply(), summary: "Good result." }));
    await post({ productId: withReviews.id });
    vi.spyOn(console, "error").mockImplementation(() => {});
    stubAi(async () => {
      throw new TypeError("fetch failed");
    });
    await post({ productId: withReviews.id });
    expect((await getProductSentiment(withReviews.id))?.summary).toBe("Good result.");
  });

  it("rate limits each admin", async () => {
    stubAi(async () => Response.json(aiReply()));
    for (let i = 0; i < LIMITS.aiSentimentPerUser.limit; i++) {
      expect((await post({ productId: withReviews.id })).status).toBe(200);
    }
    const res = await post({ productId: withReviews.id });
    expect(res.status).toBe(429);
    expect(res.headers.get("Retry-After")).toBeTruthy();
  });
});

describe("getInsights", () => {
  it("lists analysed perfumes, marks outdated ones and totals the themes", async () => {
    stubAi(async () => Response.json(aiReply()));
    await post({ productId: withReviews.id });

    let insights = await getInsights();
    const row = insights.rows.find((r) => r.id === withReviews.id)!;
    expect(row.sentiment?.breakdown.negative).toBe(1);
    expect(row.outdated).toBe(false);
    expect(row.negativeShare).toBeCloseTo(1 / 3);
    expect(row.reviews).toHaveLength(3);
    expect(insights.topIssues.find((i) => i.issue === "price")?.sentiment).toBe("negative");
    expect(insights.analyzed).toBeGreaterThanOrEqual(1);

    // A new review arrives after the analysis: the stored result is now outdated.
    await prisma.review.create({
      data: { productId: withReviews.id, rating: 4, title: "New", body: "Added later.", authorName: "Late" },
    });
    insights = await getInsights();
    expect(insights.rows.find((r) => r.id === withReviews.id)?.outdated).toBe(true);
  });

  it("lists perfumes that were never analysed after the analysed ones", async () => {
    const { rows } = await getInsights();
    const firstUnanalysed = rows.findIndex((r) => r.sentiment === null);
    const lastAnalysed = rows.map((r) => r.sentiment !== null).lastIndexOf(true);
    if (firstUnanalysed !== -1 && lastAnalysed !== -1) expect(lastAnalysed).toBeLessThan(firstUnanalysed);
  });
});

describe("breakdownPercentages", () => {
  it("adds up to 100 and handles zero reviews", () => {
    expect(breakdownPercentages({ positive: 1, negative: 1, mixed: 1 })).toEqual({
      positive: 33,
      negative: 33,
      mixed: 34,
    });
    expect(breakdownPercentages({ positive: 0, negative: 0, mixed: 0 })).toEqual({
      positive: 0,
      negative: 0,
      mixed: 0,
    });
  });
});
