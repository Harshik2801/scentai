import { NextResponse } from "next/server";
import { z } from "zod";
import { badRequest, readJson, requireAdmin } from "@/lib/admin/guard";
import { analyzeProduct } from "@/lib/sentiment";
import { consume, LIMITS, tooManyRequests } from "@/lib/rate-limit";

const bodySchema = z.object({ productId: z.string().min(1, "Missing productId.").max(50) });

/**
 * POST /api/admin/sentiment { productId }: analyse one perfume's reviews with the AI and
 * store the result (shown on its product page and on /admin/insights).
 * 401/403 not an admin, 400 bad input, 404 unknown perfume, 429 rate limit,
 * 502 AI failed, 503 AI service down.
 */
export async function POST(req: Request) {
  const gate = await requireAdmin();
  if (!gate.ok) return gate.response;

  const limit = consume(`ai-sentiment:user:${gate.userId}`, LIMITS.aiSentimentPerUser);
  if (!limit.ok) return tooManyRequests(limit.retryAfterSec);

  const parsed = bodySchema.safeParse(await readJson(req));
  if (!parsed.success) return badRequest(parsed.error.issues);

  const result = await analyzeProduct(parsed.data.productId);
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
  return NextResponse.json({ sentiment: result.sentiment });
}
