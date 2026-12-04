import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin/guard";
import { retrainModel } from "@/lib/pricing";
import { consume, LIMITS, tooManyRequests } from "@/lib/rate-limit";

/**
 * POST /api/admin/pricing/retrain: generate fresh synthetic sales history for the current
 * catalog and train a new demand model. Returns the model's error numbers on unseen days.
 * 401/403 not an admin, 429 rate limit (training uses the CPU), 502 pricing service failed,
 * 503 AI service down.
 */
export async function POST() {
  const gate = await requireAdmin();
  if (!gate.ok) return gate.response;

  const limit = consume(`pricing-retrain:user:${gate.userId}`, LIMITS.pricingRetrainPerUser);
  if (!limit.ok) return tooManyRequests(limit.retryAfterSec);

  const result = await retrainModel();
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
  return NextResponse.json({ model: result.model });
}
