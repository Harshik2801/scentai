import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { PURCHASED_STATUSES } from "@/lib/orders";

/**
 * Viewer offer: a signed-in shopper who has looked at the same perfume several times in one
 * day, without buying it, gets a small, clearly labelled discount on that perfume. The price
 * only ever goes DOWN for a shopper; nobody is charged more because of what they looked at.
 *
 * Nothing is stored for the offer itself. It is worked out from the ProductView rows each time,
 * so the product page, the cart and the checkout (which charges the price) always agree.
 */
export const OFFER_VIEWS_NEEDED = 3;
export const OFFER_PERCENT = 5;
export const OFFER_WINDOW_MS = 24 * 60 * 60 * 1000;

export type Offer = { percent: number; expiresAt: Date };

type Db = Prisma.TransactionClient | typeof prisma;

/** Price after a percentage discount, rounded to whole cents. */
export const discountedCents = (priceCents: number, percent: number) =>
  Math.round((priceCents * (100 - percent)) / 100);

/** Active offers for one user, keyed by product id. */
export async function getOffers(
  userId: string,
  productIds: string[],
  db: Db = prisma,
  now = new Date(),
): Promise<Map<string, Offer>> {
  const offers = new Map<string, Offer>();
  if (productIds.length === 0) return offers;
  const since = new Date(now.getTime() - OFFER_WINDOW_MS);

  const [views, bought] = await Promise.all([
    db.productView.findMany({
      where: { userId, productId: { in: productIds }, createdAt: { gte: since } },
      select: { productId: true, createdAt: true },
      orderBy: { createdAt: "desc" },
    }),
    db.orderItem.findMany({
      where: {
        productId: { in: productIds },
        order: { userId, status: { in: PURCHASED_STATUSES }, createdAt: { gte: since } },
      },
      select: { productId: true },
    }),
  ]);
  const purchased = new Set(bought.map((b) => b.productId));

  const byProduct = new Map<string, Date[]>();
  for (const v of views) {
    const list = byProduct.get(v.productId) ?? [];
    list.push(v.createdAt);
    byProduct.set(v.productId, list);
  }
  for (const [productId, times] of byProduct) {
    if (times.length < OFFER_VIEWS_NEEDED || purchased.has(productId)) continue;
    // Newest first: the offer lasts until the view that makes it qualify ages out of the window.
    const qualifying = times[OFFER_VIEWS_NEEDED - 1];
    offers.set(productId, {
      percent: OFFER_PERCENT,
      expiresAt: new Date(qualifying.getTime() + OFFER_WINDOW_MS),
    });
  }
  return offers;
}

/** Whole hours until an offer ends (at least 1), for the product page banner. */
export function hoursLeft(expiresAt: Date, now = new Date()) {
  return Math.max(1, Math.ceil((expiresAt.getTime() - now.getTime()) / 3_600_000));
}
