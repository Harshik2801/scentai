import { z } from "zod";

/** Shapes returned by the Python pricing service (POST /ai/pricing/*). Checked before use. */
export const priceFactorSchema = z.object({
  factor: z.string(),
  deltaPct: z.number(),
  text: z.string(),
});

export const priceSuggestionSchema = z.object({
  productId: z.string(),
  name: z.string().default(""),
  currentPriceCents: z.number().int(),
  suggestedPriceCents: z.number().int(),
  changePct: z.number(),
  confidence: z.number().min(0).max(1),
  forecastUnitsPerDay: z.number(),
  baselineUnitsPerDay: z.number(),
  demandRatio: z.number(),
  elasticity: z.number(),
  competitorPriceCents: z.number().int(),
  factors: z.array(priceFactorSchema),
  boundsNote: z.string().nullable().optional(),
  minPriceCents: z.number().int().default(0),
  expectedRevenueChangePct: z.number().nullable().optional(),
  expectedProfitChangePct: z.number().nullable().optional(),
  simulatedData: z.boolean().default(true),
});
export type PriceSuggestion = z.infer<typeof priceSuggestionSchema>;

export const modelInfoSchema = z.object({
  trainedAt: z.string(),
  products: z.number().int(),
  trainRows: z.number().int(),
  testRows: z.number().int(),
  maeTest: z.number(),
  rmseTest: z.number(),
  baselineMae: z.number(),
  meanUnitsTest: z.number(),
  synthetic: z.boolean().default(true),
});
export type ModelInfo = z.infer<typeof modelInfoSchema>;

export const batchResponseSchema = z.object({
  suggestions: z.array(priceSuggestionSchema),
  model: modelInfoSchema,
});

/** What the shop tells the pricing service about one perfume (prices in cents). */
export type PricingFacts = {
  productId: string;
  name: string;
  costCents: number;
  priceCents: number;
  stock: number;
  views24h: number;
  viewsBaselinePerDay: number | null;
};
