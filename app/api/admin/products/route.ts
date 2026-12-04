import { NextResponse } from "next/server";
import { adminErrorResponse, badRequest, readJson, requireAdmin } from "@/lib/admin/guard";
import { createProduct } from "@/lib/admin/products";
import { productInputSchema } from "@/lib/validation";

/**
 * POST /api/admin/products: create a perfume.
 * 401/403 not an admin, 400 invalid input or unknown category, 409 slug taken, 429 rate limit.
 */
export async function POST(req: Request) {
  const gate = await requireAdmin();
  if (!gate.ok) return gate.response;

  const parsed = productInputSchema.safeParse(await readJson(req));
  if (!parsed.success) return badRequest(parsed.error.issues);

  try {
    const product = await createProduct(parsed.data);
    return NextResponse.json({ product }, { status: 201 });
  } catch (err) {
    return adminErrorResponse(err, "create product");
  }
}
