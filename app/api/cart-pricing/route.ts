import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { discountedCents, getOffers } from "@/lib/offers";
import { prisma } from "@/lib/prisma";

/**
 * GET /api/cart-pricing?ids=a,b,c: today's price for each cart item, plus the shopper's viewer
 * offer if they have one. The cart and checkout pages use it so they never show a stale price
 * (the cart in the browser remembers the price from when the item was added).
 *
 * Prices are public; offers are only returned for a signed-in shopper, for their own account.
 */
export async function GET(req: Request) {
  const ids = [
    ...new Set((new URL(req.url).searchParams.get("ids") ?? "").split(",").map((s) => s.trim()).filter(Boolean)),
  ].slice(0, 50);
  if (ids.length === 0) return NextResponse.json({ items: {} }, { headers: { "Cache-Control": "no-store" } });

  const session = await auth();
  const [products, offers] = await Promise.all([
    prisma.product.findMany({ where: { id: { in: ids } }, select: { id: true, priceCents: true, stock: true } }),
    session?.user?.id ? getOffers(session.user.id, ids) : Promise.resolve(new Map()),
  ]);

  const items = Object.fromEntries(
    products.map((p) => {
      const offer = offers.get(p.id);
      return [
        p.id,
        {
          priceCents: p.priceCents,
          offerPercent: offer?.percent ?? 0,
          unitCents: offer ? discountedCents(p.priceCents, offer.percent) : p.priceCents,
          offerExpiresAt: offer ? offer.expiresAt.toISOString() : null,
          stock: p.stock,
        },
      ];
    }),
  );
  return NextResponse.json({ items }, { headers: { "Cache-Control": "no-store" } });
}
