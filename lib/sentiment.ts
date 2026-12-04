import type { ProductSentiment } from "@prisma/client";
import { z } from "zod";
import { aiFetch } from "@/lib/ai-client";
import { prisma } from "@/lib/prisma";
import {
  aiSentimentResponseSchema,
  issueSchema,
  reviewAnalysisSchema,
  type SentimentIssue,
  type SentimentView,
} from "@/lib/sentiment-types";

/**
 * AI review analysis (Task 7). Results are stored in ProductSentiment, so product pages read
 * the database and never call the AI. An admin re-runs the analysis from /admin/insights.
 */

/** The Python service reads at most this many reviews (the newest ones). */
const MAX_REVIEWS_SENT = 50;

export type AnalyzeResult =
  | { ok: true; sentiment: SentimentView }
  | { ok: false; status: number; error: string };

export function toView(row: ProductSentiment): SentimentView {
  // The JSON columns were written by us, but parse them anyway: a bad row must not crash a page.
  const issues = z.array(issueSchema).safeParse(row.issues);
  const analyses = z.array(reviewAnalysisSchema).safeParse(row.reviewAnalyses);
  return {
    productId: row.productId,
    summary: row.summary,
    breakdown: { positive: row.positive, negative: row.negative, mixed: row.mixed },
    issues: issues.success ? issues.data : [],
    reviewAnalyses: analyses.success ? analyses.data : [],
    reviewCount: row.reviewCount,
    analyzedAt: row.analyzedAt,
  };
}

/** The stored analysis for a product, or null (never analysed, or the database is down). */
export async function getProductSentiment(productId: string): Promise<SentimentView | null> {
  try {
    const row = await prisma.productSentiment.findUnique({ where: { productId } });
    return row ? toView(row) : null;
  } catch {
    return null;
  }
}

/** Send the product's reviews to the Python service and store the result. */
export async function analyzeProduct(productId: string): Promise<AnalyzeResult> {
  const product = await prisma.product.findUnique({
    where: { id: productId },
    select: {
      name: true,
      _count: { select: { reviews: true } },
      reviews: {
        orderBy: { createdAt: "desc" },
        take: MAX_REVIEWS_SENT,
        select: { id: true, rating: true, title: true, body: true },
      },
    },
  });
  if (!product) return { ok: false, status: 404, error: "Perfume not found." };

  const result = await aiFetch<unknown>("/ai/sentiment", {
    method: "POST",
    body: { productName: product.name, reviews: product.reviews },
    timeoutMs: 90_000,
  });
  if (!result.ok) {
    if (result.status === 0) {
      return {
        ok: false,
        status: 503,
        error: "The AI service is not available right now. Please try again later.",
      };
    }
    console.error(`[admin] sentiment failed: ${result.status} ${result.error}`);
    return { ok: false, status: 502, error: "The AI could not analyse the reviews. Please try again." };
  }

  const parsed = aiSentimentResponseSchema.safeParse(result.data);
  if (!parsed.success) {
    console.error("[admin] sentiment: unexpected response shape from the AI service");
    return { ok: false, status: 502, error: "The AI returned an unexpected answer. Please try again." };
  }
  const { summary, sentimentBreakdown: b, issues, reviewAnalyses } = parsed.data;
  const data = {
    summary,
    positive: b.positive,
    negative: b.negative,
    mixed: b.mixed,
    issues,
    reviewAnalyses,
    reviewCount: product._count.reviews,
    analyzedAt: new Date(),
  };
  const row = await prisma.productSentiment.upsert({
    where: { productId },
    create: { productId, ...data },
    update: data,
  });
  return { ok: true, sentiment: toView(row) };
}

export type InsightRow = {
  id: string;
  name: string;
  brand: string;
  slug: string;
  reviewCount: number;
  sentiment: SentimentView | null;
  /** The product has more or fewer reviews now than when it was analysed. */
  outdated: boolean;
  /** Share of negative reviews, used to list the products with problems first. */
  negativeShare: number;
  reviews: { id: string; rating: number; title: string; body: string; who: string }[];
};

export type Insights = {
  rows: InsightRow[];
  analyzed: number;
  outdated: number;
  total: number;
  totals: { positive: number; negative: number; mixed: number };
  /** Recurring themes summed over all analysed perfumes. */
  topIssues: { issue: string; count: number; products: number; sentiment: SentimentIssue["sentiment"] }[];
};

export async function getInsights(): Promise<Insights> {
  const products = await prisma.product.findMany({
    orderBy: { name: "asc" },
    select: {
      id: true,
      name: true,
      brand: true,
      slug: true,
      sentiment: true,
      reviews: {
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          rating: true,
          title: true,
          body: true,
          authorName: true,
          author: { select: { name: true } },
        },
      },
    },
  });

  const rows: InsightRow[] = products.map((p) => {
    const sentiment = p.sentiment ? toView(p.sentiment) : null;
    const total = sentiment ? sentiment.breakdown.positive + sentiment.breakdown.negative + sentiment.breakdown.mixed : 0;
    return {
      id: p.id,
      name: p.name,
      brand: p.brand,
      slug: p.slug,
      reviewCount: p.reviews.length,
      sentiment,
      outdated: sentiment !== null && sentiment.reviewCount !== p.reviews.length,
      negativeShare: sentiment && total > 0 ? sentiment.breakdown.negative / total : 0,
      reviews: p.reviews.map((r) => ({
        id: r.id,
        rating: r.rating,
        title: r.title,
        body: r.body,
        who: r.authorName ?? r.author?.name ?? "Customer",
      })),
    };
  });
  // Products with the highest share of negative reviews first, then the ones never analysed.
  rows.sort((a, b) => {
    if ((a.sentiment === null) !== (b.sentiment === null)) return a.sentiment === null ? 1 : -1;
    return b.negativeShare - a.negativeShare || a.name.localeCompare(b.name);
  });

  const totals = { positive: 0, negative: 0, mixed: 0 };
  const issueMap = new Map<string, { count: number; products: number; votes: Record<string, number> }>();
  for (const r of rows) {
    if (!r.sentiment) continue;
    totals.positive += r.sentiment.breakdown.positive;
    totals.negative += r.sentiment.breakdown.negative;
    totals.mixed += r.sentiment.breakdown.mixed;
    for (const i of r.sentiment.issues) {
      const entry = issueMap.get(i.issue) ?? { count: 0, products: 0, votes: {} };
      entry.count += i.count;
      entry.products += 1;
      entry.votes[i.sentiment] = (entry.votes[i.sentiment] ?? 0) + i.count;
      issueMap.set(i.issue, entry);
    }
  }
  const topIssues = [...issueMap.entries()]
    .map(([issue, e]) => ({
      issue,
      count: e.count,
      products: e.products,
      sentiment: (Object.entries(e.votes).sort((a, b) => b[1] - a[1])[0][0]) as SentimentIssue["sentiment"],
    }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 10);

  return {
    rows,
    analyzed: rows.filter((r) => r.sentiment).length,
    outdated: rows.filter((r) => r.outdated).length,
    total: rows.length,
    totals,
    topIssues,
  };
}
