import { NextResponse } from "next/server";
import { z } from "zod";
import { badRequest, readJson, requireAdmin } from "@/lib/admin/guard";
import { applyPrice, PriceApplyError } from "@/lib/pricing";

const bodySchema = z.object({
  productId: z.string().min(1, "Missing productId.").max(50),
  priceCents: z.number().int("Price must be a whole number of cents.").min(1).max(10_000_000),
  reason: z.string().trim().max(500).optional(),
});

/**
 * POST /api/admin/pricing/apply { productId, priceCents, reason? }: set a perfume's price to a
 * suggested value and log the change. 401/403 not an admin, 400 invalid or below the minimum
 * price (cost x 1.4), 404 unknown perfume, 409 price unchanged, 429 rate limit.
 */
export async function POST(req: Request) {
  const gate = await requireAdmin();
  if (!gate.ok) return gate.response;

  const parsed = bodySchema.safeParse(await readJson(req));
  if (!parsed.success) return badRequest(parsed.error.issues);

  try {
    const change = await applyPrice(parsed.data.productId, parsed.data.priceCents, gate.userId, parsed.data.reason);
    return NextResponse.json({ change });
  } catch (err) {
    if (err instanceof PriceApplyError) return NextResponse.json({ error: err.message }, { status: err.status });
    console.error("[admin] apply price failed:", (err as Error).message);
    return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500 });
  }
}
