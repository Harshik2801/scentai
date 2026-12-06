import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { AdminError } from "@/lib/admin/errors";
import { updateOrderStatus } from "@/lib/admin/orders";
import { consume, LIMITS, tooManyRequests } from "@/lib/rate-limit";

/**
 * POST /api/orders/[id]/cancel: a customer cancels their OWN order. The stock goes back.
 * Only orders that have not shipped can be cancelled (the same state machine the admin uses).
 *
 * 401 not signed in, 404 no such order for this user (also for other people's orders, so ids
 * cannot be probed), 409 already shipped / delivered / cancelled, 429 too many requests.
 */
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) {
    return NextResponse.json({ error: "Please sign in to cancel an order." }, { status: 401 });
  }
  const limit = consume(`order-cancel:user:${userId}`, LIMITS.orderCancelPerUser);
  if (!limit.ok) return tooManyRequests(limit.retryAfterSec);

  const { id } = await params;
  try {
    const order = await updateOrderStatus(id, "CANCELLED", userId);
    return NextResponse.json({ order });
  } catch (err) {
    if (err instanceof AdminError) {
      const message =
        err.status === 409 && /cannot become/.test(err.message)
          ? "This order can no longer be cancelled because it has already shipped or been closed."
          : err.message;
      return NextResponse.json({ error: message }, { status: err.status });
    }
    console.error("[orders] cancel failed:", (err as Error).message);
    return NextResponse.json({ error: "Could not cancel the order. Please try again." }, { status: 500 });
  }
}
