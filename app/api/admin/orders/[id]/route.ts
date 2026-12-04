import { NextResponse } from "next/server";
import { adminErrorResponse, badRequest, readJson, requireAdmin } from "@/lib/admin/guard";
import { updateOrderStatus } from "@/lib/admin/orders";
import { orderStatusSchema } from "@/lib/validation";

/**
 * PATCH /api/admin/orders/[id] { status }: move an order to its next status.
 * Cancelling puts the stock back. 400 invalid body, 404 unknown order,
 * 409 transition not allowed (e.g. SHIPPED to PAID) or changed by someone else.
 */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const gate = await requireAdmin();
  if (!gate.ok) return gate.response;

  const parsed = orderStatusSchema.safeParse(await readJson(req));
  if (!parsed.success) return badRequest(parsed.error.issues);

  const { id } = await params;
  try {
    const order = await updateOrderStatus(id, parsed.data.status);
    return NextResponse.json({ order });
  } catch (err) {
    return adminErrorResponse(err, "update order status");
  }
}
