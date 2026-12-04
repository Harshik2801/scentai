import { NextResponse } from "next/server";
import { adminErrorResponse, requireAdmin } from "@/lib/admin/guard";
import { deleteStoreReview } from "@/lib/admin/reviews";

/** DELETE /api/admin/store-reviews/[id]: remove a store (service) review. */
export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const gate = await requireAdmin();
  if (!gate.ok) return gate.response;

  const { id } = await params;
  try {
    await deleteStoreReview(id);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return adminErrorResponse(err, "delete store review");
  }
}
