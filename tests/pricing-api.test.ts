import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/auth", () => ({ auth: vi.fn() }));

import { auth } from "@/auth";
import { POST as applyRoute } from "@/app/api/admin/pricing/apply/route";
import { POST as retrainRoute } from "@/app/api/admin/pricing/retrain/route";
import {
  getPricingFacts,
  getRecentPriceChanges,
  getSuggestions,
  getViewsByDevice,
  MIN_MARKUP,
} from "@/lib/pricing";
import { LIMITS, resetAllRateLimits } from "@/lib/rate-limit";
import { prisma } from "@/lib/prisma";

const PREFIX = "vitest-pricing-";
const stamp = Date.now();
const mockedAuth = vi.mocked(auth as unknown as () => Promise<unknown>);
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

let admin: { id: string };
let customer: { id: string };
let product: { id: string; priceCents: number; costCents: number };

const as = (u: { id: string } | null, role = "ADMIN") =>
  mockedAuth.mockResolvedValue(u ? { user: { id: u.id, name: "T", role } } : null);

const apply = (body: unknown) =>
  applyRoute(
    new Request("http://localhost/api/admin/pricing/apply", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );

function stubAi(impl: (url: string, init: RequestInit) => Promise<Response>) {
  const fn = vi.fn(impl);
  vi.stubGlobal("fetch", fn);
  return fn;
}

const MODEL = {
  trainedAt: "2026-12-04T10:00:00+00:00",
  products: 3,
  trainRows: 800,
  testRows: 200,
  maeTest: 1.6,
  rmseTest: 2.2,
  baselineMae: 2.1,
  meanUnitsTest: 4.2,
  synthetic: true,
};
const suggestion = (productId: string) => ({
  productId,
  name: "X",
  currentPriceCents: 10_000,
  suggestedPriceCents: 11_000,
  changePct: 10,
  confidence: 0.7,
  forecastUnitsPerDay: 5,
  baselineUnitsPerDay: 4,
  demandRatio: 1.25,
  elasticity: -1.4,
  competitorPriceCents: 10_500,
  factors: [{ factor: "demand", deltaPct: 3, text: "Forecast demand is 1.3x the average: +3%" }],
  boundsNote: null,
  simulatedData: true,
});

beforeAll(async () => {
  const mk = (tag: string, role: "ADMIN" | "CUSTOMER") =>
    prisma.user.create({
      data: { email: `${PREFIX}${tag}-${stamp}@example.com`, passwordHash: "x", role },
      select: { id: true },
    });
  admin = await mk("admin", "ADMIN");
  customer = await mk("customer", "CUSTOMER");
  const category = await prisma.category.findFirstOrThrow();
  product = await prisma.product.create({
    data: {
      slug: `${PREFIX}p-${stamp}`,
      name: "Pricing Test Perfume",
      brand: "Test House",
      description: "Created by the pricing tests.",
      notes: ["Rose"],
      sizeMl: 50,
      priceCents: 10_000,
      costCents: 4_000,
      stock: 12,
      genderOption: { connect: { slug: "unisex" } },
      category: { connect: { id: category.id } },
    },
    select: { id: true, priceCents: true, costCents: true },
  });
});
beforeEach(async () => {
  resetAllRateLimits();
  as(admin);
  await prisma.product.update({ where: { id: product.id }, data: { priceCents: 10_000 } });
  await prisma.priceChange.deleteMany({ where: { productId: product.id } });
  await prisma.productView.deleteMany({ where: { productId: product.id } });
});
afterEach(() => vi.unstubAllGlobals());
afterAll(async () => {
  await prisma.product.deleteMany({ where: { slug: { startsWith: PREFIX } } }); // cascades
  await prisma.user.deleteMany({ where: { email: { startsWith: PREFIX } } });
  await prisma.$disconnect();
});

describe("POST /api/admin/pricing/apply", () => {
  it("changes the price and writes an audit row (admin sees the new price)", async () => {
    const res = await apply({ productId: product.id, priceCents: 11_000, reason: "Demand is up" });
    expect(res.status).toBe(200);
    expect((await res.json()).change).toMatchObject({ oldPriceCents: 10_000, newPriceCents: 11_000 });

    expect((await prisma.product.findUniqueOrThrow({ where: { id: product.id } })).priceCents).toBe(11_000);
    const log = await prisma.priceChange.findFirstOrThrow({ where: { productId: product.id } });
    expect(log).toMatchObject({ oldPriceCents: 10_000, newPriceCents: 11_000, source: "AI_SUGGESTION", userId: admin.id });
    expect(log.reason).toBe("Demand is up");

    const recent = await getRecentPriceChanges();
    expect(recent[0]).toMatchObject({ newPriceCents: 11_000, product: { name: "Pricing Test Perfume" } });
  });

  it("is admin only", async () => {
    as(null);
    expect((await apply({ productId: product.id, priceCents: 11_000 })).status).toBe(401);
    as(customer, "CUSTOMER");
    expect((await apply({ productId: product.id, priceCents: 11_000 })).status).toBe(403);
    expect((await prisma.product.findUniqueOrThrow({ where: { id: product.id } })).priceCents).toBe(10_000);
  });

  it("rejects a price below cost x 1.4, and bad input", async () => {
    const min = Math.ceil(product.costCents * MIN_MARKUP); // 5 600
    const low = await apply({ productId: product.id, priceCents: min - 1 });
    expect(low.status).toBe(400);
    expect((await low.json()).error).toMatch(/at least cost/);
    expect((await apply({ productId: product.id, priceCents: min })).status).toBe(200);

    expect((await apply("not json")).status).toBe(400);
    expect((await apply({ priceCents: 5_000 })).status).toBe(400);
    expect((await apply({ productId: product.id, priceCents: 99.5 })).status).toBe(400);
    expect((await apply({ productId: product.id, priceCents: -5 })).status).toBe(400);
  });

  it("returns 404 for an unknown perfume and 409 when the price is already that", async () => {
    expect((await apply({ productId: "nope", priceCents: 9_000 })).status).toBe(404);
    expect((await apply({ productId: product.id, priceCents: 10_000 })).status).toBe(409);
    expect(await prisma.priceChange.count({ where: { productId: product.id } })).toBe(0);
  });
});

describe("POST /api/admin/pricing/retrain", () => {
  it("sends the catalog to the pricing service and returns the model's error numbers", async () => {
    const fn = stubAi(async () => Response.json(MODEL));
    const res = await retrainRoute();
    expect(res.status).toBe(200);
    expect((await res.json()).model.maeTest).toBe(1.6);
    const [url, init] = fn.mock.calls[0];
    expect(String(url)).toMatch(/\/ai\/pricing\/retrain$/);
    const sent = JSON.parse(String(init.body)) as { products: { productId: string }[] };
    expect(sent.products.some((p) => p.productId === product.id)).toBe(true);
  });

  it("is admin only, rate limited, and reports a down or failing service", async () => {
    const fn = stubAi(async () => Response.json(MODEL));
    as(customer, "CUSTOMER");
    expect((await retrainRoute()).status).toBe(403);
    expect(fn).not.toHaveBeenCalled();

    as(admin);
    for (let i = 0; i < LIMITS.pricingRetrainPerUser.limit; i++) expect((await retrainRoute()).status).toBe(200);
    expect((await retrainRoute()).status).toBe(429);

    resetAllRateLimits();
    stubAi(async () => {
      throw new TypeError("fetch failed");
    });
    expect((await retrainRoute()).status).toBe(503);
    vi.spyOn(console, "error").mockImplementation(() => {});
    stubAi(async () => Response.json({ error: "boom" }, { status: 500 }));
    expect((await retrainRoute()).status).toBe(502);
  });
});

describe("pricing facts and suggestions", () => {
  it("collects real stock, cost, price and page views per perfume", async () => {
    const make = (agoMs: number, device = "desktop") => ({
      productId: product.id,
      visitorId: `${PREFIX}v`,
      device,
      createdAt: new Date(Date.now() - agoMs),
    });
    await prisma.productView.createMany({
      data: [
        make(HOUR), make(2 * HOUR), make(3 * HOUR, "mobile"), // last 24 hours: 3
        make(2 * DAY), make(3 * DAY), make(4 * DAY), make(5 * DAY, "mobile"), // earlier: 4 in 7 days
        make(30 * DAY), // too old for either window
      ],
    });
    const facts = (await getPricingFacts()).find((f) => f.productId === product.id)!;
    expect(facts).toMatchObject({ costCents: 4_000, priceCents: 10_000, stock: 12, views24h: 3 });
    expect(facts.viewsBaselinePerDay).toBeCloseTo(4 / 7);

    const devices = await getViewsByDevice();
    expect(devices.find((d) => d.device === "desktop")!.views).toBeGreaterThanOrEqual(5);
    expect(devices.find((d) => d.device === "mobile")!.views).toBeGreaterThanOrEqual(2);
  });

  it("has no baseline when there were no earlier views", async () => {
    const facts = (await getPricingFacts()).find((f) => f.productId === product.id)!;
    expect(facts.views24h).toBe(0);
    expect(facts.viewsBaselinePerDay).toBeNull();
  });

  it("parses the batch answer and keeps one suggestion per product", async () => {
    const fn = stubAi(async () => Response.json({ suggestions: [suggestion(product.id)], model: MODEL }));
    const res = await getSuggestions([
      { productId: product.id, name: "X", costCents: 4_000, priceCents: 10_000, stock: 12, views24h: 0, viewsBaselinePerDay: null },
    ]);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.suggestions[0].suggestedPriceCents).toBe(11_000);
      expect(res.model.synthetic).toBe(true);
    }
    expect(String(fn.mock.calls[0][0])).toMatch(/\/ai\/pricing\/suggest-batch$/);
  });

  it("reports an unreachable service and an unexpected answer", async () => {
    stubAi(async () => {
      throw new TypeError("fetch failed");
    });
    expect(await getSuggestions([])).toMatchObject({ ok: false, status: 503 });
    vi.spyOn(console, "error").mockImplementation(() => {});
    stubAi(async () => Response.json({ suggestions: [{ productId: "x" }], model: MODEL }));
    expect(await getSuggestions([])).toMatchObject({ ok: false, status: 502 });
  });
});
