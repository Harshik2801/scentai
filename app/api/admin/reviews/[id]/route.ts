import { NextResponse } from "next/server";
import { adminErrorResponse, requireAdmin } from "@/lib/admin/guard";
import { deleteProductReview } from "@/lib/admin/reviews";
import { refreshSentimentInBackground } from "@/lib/sentiment-refresh";

/** DELETE /api/admin/reviews/[id]: remove a perfume review and recalculate the rating. */
export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const gate = await requireAdmin();
  if (!gate.ok) return gate.response;

  const { id } = await params;
  try {
    const result = await deleteProductReview(id);
    // A removed review changes what customers say: refresh the AI summary after we respond.
    refreshSentimentInBackground(result.productId);
    return NextResponse.json(result);
  } catch (err) {
    return adminErrorResponse(err, "delete review");
  }
}
