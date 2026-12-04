import { NextResponse } from "next/server";
import { adminErrorResponse, badRequest, readJson, requireAdmin } from "@/lib/admin/guard";
import { deleteProduct, updateProduct } from "@/lib/admin/products";
import { productUpdateSchema } from "@/lib/validation";

type Ctx = { params: Promise<{ id: string }> };

/**
 * PATCH /api/admin/products/[id]: update some or all fields (e.g. only `stock`).
 * 400 invalid, 404 unknown id, 409 slug taken.
 */
export async function PATCH(req: Request, { params }: Ctx) {
  const gate = await requireAdmin();
  if (!gate.ok) return gate.response;

  const parsed = productUpdateSchema.safeParse(await readJson(req));
  if (!parsed.success) return badRequest(parsed.error.issues);

  const { id } = await params;
  try {
    const product = await updateProduct(id, parsed.data);
    return NextResponse.json({ product });
  } catch (err) {
    return adminErrorResponse(err, "update product");
  }
}

/** DELETE /api/admin/products/[id]: only perfumes that were never ordered (else 409). */
export async function DELETE(_req: Request, { params }: Ctx) {
  const gate = await requireAdmin();
  if (!gate.ok) return gate.response;

  const { id } = await params;
  try {
    await deleteProduct(id);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return adminErrorResponse(err, "delete product");
  }
}
