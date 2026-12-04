import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { CheckoutError, createOrder, PriceChangedError } from "@/lib/orders";
import { checkoutSchema } from "@/lib/validation";
import { consume, LIMITS, tooManyRequests } from "@/lib/rate-limit";

/**
 * POST /api/orders: mock checkout. Creates a PAID order from the cart.
 *
 * 401 not signed in, 400 invalid body, 409 product missing, out of stock or the total changed,
 * 429 too many checkouts in a short time, 500 database error.
 */
export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Please sign in to check out." }, { status: 401 });
  }

  const limit = consume(`checkout:user:${session.user.id}`, LIMITS.checkoutPerUser);
  if (!limit.ok) return tooManyRequests(limit.retryAfterSec);

  const parsed = checkoutSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid order." },
      { status: 400 },
    );
  }

  try {
    const order = await createOrder(session.user.id, parsed.data);
    return NextResponse.json({ order }, { status: 201 });
  } catch (err) {
    // Must come first: PriceChangedError is a CheckoutError too.
    if (err instanceof PriceChangedError) {
      return NextResponse.json(
        { error: err.message, totalCents: err.totalCents, priceChanged: true },
        { status: 409 },
      );
    }
    if (err instanceof CheckoutError) {
      return NextResponse.json(
        { error: err.message, productId: err.productId },
        { status: 409 },
      );
    }
    console.error("[orders] checkout failed:", (err as Error).message);
    return NextResponse.json(
      { error: "Could not place the order. Please try again." },
      { status: 500 },
    );
  }
}
