import { aiFetch } from "@/lib/ai-client";
import { prisma } from "@/lib/prisma";
import {
  batchResponseSchema,
  modelInfoSchema,
  type ModelInfo,
  type PriceSuggestion,
  type PricingFacts,
} from "@/lib/pricing-types";

/**
 * Dynamic pricing (Task 8). The Python service forecasts demand and applies the pricing rules;
 * this file collects the real facts it needs (price, cost, stock, page views), asks for
 * suggestions, and applies one when an admin clicks Apply. Prices are never changed
 * automatically, and every shopper on every device sees the same price.
 */

const DAY_MS = 24 * 60 * 60 * 1000;

/** Real facts for every perfume. Views: last 24 hours, and the daily average of the 7 days before. */
export async function getPricingFacts(now = new Date()): Promise<PricingFacts[]> {
  const dayAgo = new Date(now.getTime() - DAY_MS);
  const weekBefore = new Date(now.getTime() - 8 * DAY_MS);
  const [products, recent, earlier] = await Promise.all([
    prisma.product.findMany({
      orderBy: { name: "asc" },
      select: { id: true, name: true, costCents: true, priceCents: true, stock: true },
    }),
    prisma.productView.groupBy({ by: ["productId"], where: { createdAt: { gte: dayAgo } }, _count: { _all: true } }),
    prisma.productView.groupBy({
      by: ["productId"],
      where: { createdAt: { gte: weekBefore, lt: dayAgo } },
      _count: { _all: true },
    }),
  ]);
  const recentBy = new Map(recent.map((r) => [r.productId, r._count._all]));
  const earlierBy = new Map(earlier.map((r) => [r.productId, r._count._all]));
  return products.map((p) => {
    const earlierTotal = earlierBy.get(p.id);
    return {
      productId: p.id,
      name: p.name,
      costCents: p.costCents,
      priceCents: p.priceCents,
      stock: p.stock,
      views24h: recentBy.get(p.id) ?? 0,
      // 7 days of history; null when there were no views at all (nothing to compare with).
      viewsBaselinePerDay: earlierTotal ? earlierTotal / 7 : null,
    };
  });
}

/** Page views per device class over the last 7 days (analytics only: never used for prices). */
export async function getViewsByDevice(now = new Date()) {
  const rows = await prisma.productView.groupBy({
    by: ["device"],
    where: { createdAt: { gte: new Date(now.getTime() - 7 * DAY_MS) } },
    _count: { _all: true },
  });
  const order = ["mobile", "desktop", "tablet", "unknown"];
  return rows
    .map((r) => ({ device: r.device, views: r._count._all }))
    .sort((a, b) => order.indexOf(a.device) - order.indexOf(b.device));
}

export type SuggestionsResult =
  | { ok: true; suggestions: PriceSuggestion[]; model: ModelInfo }
  | { ok: false; status: number; error: string };

export async function getSuggestions(facts?: PricingFacts[]): Promise<SuggestionsResult> {
  const products = facts ?? (await getPricingFacts());
  const res = await aiFetch<unknown>("/ai/pricing/suggest-batch", {
    method: "POST",
    body: { products },
    timeoutMs: 120_000, // the first call trains the model
  });
  if (!res.ok) return failure(res.status, res.error);
  const parsed = batchResponseSchema.safeParse(res.data);
  if (!parsed.success) {
    console.error("[admin] pricing: unexpected response shape from the AI service");
    return { ok: false, status: 502, error: "The pricing service returned an unexpected answer." };
  }
  return { ok: true, suggestions: parsed.data.suggestions, model: parsed.data.model };
}

export type RetrainResult = { ok: true; model: ModelInfo } | { ok: false; status: number; error: string };

export async function retrainModel(): Promise<RetrainResult> {
  const res = await aiFetch<unknown>("/ai/pricing/retrain", {
    method: "POST",
    body: { products: await getPricingFacts() },
    timeoutMs: 180_000,
  });
  if (!res.ok) return failure(res.status, res.error);
  const parsed = modelInfoSchema.safeParse(res.data);
  if (!parsed.success) return { ok: false, status: 502, error: "The pricing service returned an unexpected answer." };
  return { ok: true, model: parsed.data };
}

function failure(status: number, error: string) {
  if (status === 0) {
    return {
      ok: false as const,
      status: 503,
      error: "The AI service is not available right now. Please try again later.",
    };
  }
  console.error(`[admin] pricing failed: ${status} ${error}`);
  return { ok: false as const, status: 502, error: "The pricing service could not answer. Please try again." };
}

export class PriceApplyError extends Error {
  constructor(
    message: string,
    public readonly status: number,
  ) {
    super(message);
    this.name = "PriceApplyError";
  }
}

/** Minimum markup over cost; the same rule the pricing service uses for its floor. */
export const MIN_MARKUP = 1.4;

/**
 * Change a perfume's price and write an audit row, in one transaction.
 * Rejects a price below cost x 1.4 (the engine never suggests one, and an admin should use
 * the product form for a deliberate loss-making price).
 */
export async function applyPrice(productId: string, newPriceCents: number, userId: string, reason?: string) {
  return prisma.$transaction(async (tx) => {
    const product = await tx.product.findUnique({
      where: { id: productId },
      select: { id: true, name: true, priceCents: true, costCents: true },
    });
    if (!product) throw new PriceApplyError("Perfume not found.", 404);
    if (newPriceCents < Math.ceil(product.costCents * MIN_MARKUP)) {
      throw new PriceApplyError(
        `The price must be at least cost x ${MIN_MARKUP} (${Math.ceil(product.costCents * MIN_MARKUP)} cents).`,
        400,
      );
    }
    if (newPriceCents === product.priceCents) throw new PriceApplyError("That is already the current price.", 409);
    await tx.product.update({ where: { id: productId }, data: { priceCents: newPriceCents } });
    await tx.priceChange.create({
      data: {
        productId,
        userId,
        oldPriceCents: product.priceCents,
        newPriceCents,
        source: "AI_SUGGESTION",
        reason: reason?.slice(0, 500) ?? null,
      },
    });
    return { id: product.id, name: product.name, oldPriceCents: product.priceCents, newPriceCents };
  });
}

export function getRecentPriceChanges(limit = 8) {
  return prisma.priceChange.findMany({
    orderBy: { createdAt: "desc" },
    take: limit,
    select: {
      id: true,
      oldPriceCents: true,
      newPriceCents: true,
      source: true,
      createdAt: true,
      product: { select: { name: true } },
      user: { select: { name: true, email: true } },
    },
  });
}
