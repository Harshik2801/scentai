import { z } from "zod";

/**
 * Shapes of the AI review analysis (Task 7). The same shapes come back from the Python
 * service (POST /ai/sentiment) and are stored as JSON in ProductSentiment, so everything read
 * from the database is checked against these schemas instead of being trusted.
 */
export const sentimentSchema = z.enum(["positive", "negative", "mixed"]);
export type Sentiment = z.infer<typeof sentimentSchema>;

export const issueSchema = z.object({
  issue: z.string(),
  /** Number of reviews that mention the issue (one review can mention several issues). */
  count: z.number().int().min(1),
  sentiment: sentimentSchema,
});
export type SentimentIssue = z.infer<typeof issueSchema>;

export const themeSchema = z.object({ theme: z.string(), sentiment: sentimentSchema });
export type ReviewTheme = z.infer<typeof themeSchema>;

export const reviewAnalysisSchema = z.object({
  reviewId: z.string(),
  sentiment: sentimentSchema,
  keyPoints: z.array(z.string()),
  /** Topics this one review mentions. Rows stored before themes existed have none. */
  themes: z.array(themeSchema).default([]),
});
export type ReviewAnalysis = z.infer<typeof reviewAnalysisSchema>;

/** Body returned by the Python service. */
export const aiSentimentResponseSchema = z.object({
  summary: z.string().min(1),
  sentimentBreakdown: z.object({
    positive: z.number().int().min(0),
    negative: z.number().int().min(0),
    mixed: z.number().int().min(0),
  }),
  issues: z.array(issueSchema),
  reviewAnalyses: z.array(reviewAnalysisSchema),
});
export type AiSentimentResponse = z.infer<typeof aiSentimentResponseSchema>;

/** What pages show. */
export type SentimentView = {
  productId: string;
  summary: string;
  breakdown: { positive: number; negative: number; mixed: number };
  issues: SentimentIssue[];
  reviewAnalyses: ReviewAnalysis[];
  /** How many reviews the product had when it was analysed. */
  reviewCount: number;
  analyzedAt: Date;
};

/** Share of each sentiment as whole-number percentages that add up to 100 (or all 0). */
export function breakdownPercentages(b: SentimentView["breakdown"]) {
  const total = b.positive + b.negative + b.mixed;
  if (total === 0) return { positive: 0, negative: 0, mixed: 0 };
  const positive = Math.round((b.positive / total) * 100);
  const negative = Math.round((b.negative / total) * 100);
  return { positive, negative, mixed: 100 - positive - negative };
}
