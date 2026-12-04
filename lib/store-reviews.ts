import { prisma } from "@/lib/prisma";
import { PURCHASED_STATUSES } from "@/lib/orders";
import { withFallback } from "@/lib/products";
import { storeReviews as sampleStoreReviews } from "@/lib/data/store-reviews";
import type { ReviewEligibility } from "@/lib/reviews";
import type { ReviewInput } from "@/lib/validation";

/**
 * Store reviews: customers rate the shop's service (delivery, packaging, support),
 * separate from perfume reviews. Rules:
 * - only signed-in users with at least one purchased order (PAID, SHIPPED, DELIVERED);
 * - one store review per user, enforced by the unique index on StoreReview.authorId.
 * Reads fall back to the sample reviews when the database is down (footer stays filled).
 */

export type StoreReviewView = {
  id: string;
  authorName: string | null;
  rating: number;
  title: string;
  body: string;
  createdAt: string;
};

export type StoreReviewSummary = { average: number; count: number };

function summarise(ratings: number[]): StoreReviewSummary {
  const count = ratings.length;
  const average = count ? Math.round((ratings.reduce((a, b) => a + b, 0) / count) * 10) / 10 : 0;
  return { average, count };
}

/** Newest first. `limit` is used by the footer. */
export async function getStoreReviews(limit?: number): Promise<StoreReviewView[]> {
  const fallback = sampleStoreReviews.slice(0, limit);
  return withFallback(async () => {
    const rows = await prisma.storeReview.findMany({
      orderBy: { createdAt: "desc" },
      take: limit,
      include: { author: { select: { name: true } } },
    });
    return rows.map((r) => ({
      id: r.id,
      authorName: r.authorName ?? r.author?.name ?? null,
      rating: r.rating,
      title: r.title,
      body: r.body,
      createdAt: r.createdAt.toISOString(),
    }));
  }, fallback);
}

export async function getStoreReviewSummary(): Promise<StoreReviewSummary> {
  const fallback = summarise(sampleStoreReviews.map((r) => r.rating));
  return withFallback(async () => {
    const agg = await prisma.storeReview.aggregate({
      _avg: { rating: true },
      _count: { _all: true },
    });
    return {
      average: Math.round((agg._avg.rating ?? 0) * 10) / 10,
      count: agg._count._all,
    };
  }, fallback);
}

export async function getStoreReviewEligibility(
  userId: string | undefined,
): Promise<ReviewEligibility> {
  if (!userId) return { status: "signed-out" };
  const [existing, purchase] = await Promise.all([
    prisma.storeReview.findUnique({ where: { authorId: userId }, select: { id: true } }),
    prisma.order.findFirst({
      where: { userId, status: { in: PURCHASED_STATUSES } },
      select: { id: true },
    }),
  ]);
  if (existing) return { status: "already-reviewed" };
  if (!purchase) return { status: "not-purchased" };
  return { status: "can-review" };
}

/** A duplicate raises Prisma error P2002 (unique authorId); the caller maps it to 409. */
export function createStoreReview(
  user: { id: string; name: string | null },
  input: ReviewInput,
) {
  return prisma.storeReview.create({
    data: {
      authorId: user.id,
      authorName: user.name,
      rating: input.rating,
      title: input.title,
      body: input.body,
    },
  });
}
