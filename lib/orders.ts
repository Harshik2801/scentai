import { Prisma, type OrderStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { discountedCents, getOffers } from "@/lib/offers";
import type { CheckoutInput } from "@/lib/validation";

/**
 * Orders (Task 3: mock checkout).
 *
 * The browser only sends product ids and quantities. Prices, names and stock are
 * read from the database inside one transaction, so a tampered cart cannot change
 * what the customer pays and two shoppers cannot both buy the last bottle.
 * There is no payment provider: a successful checkout is recorded as PAID.
 */

/** Statuses that count as "the customer bought it" (used for verified-buyer reviews). */
export const PURCHASED_STATUSES: OrderStatus[] = ["PAID", "SHIPPED", "DELIVERED"];

/** Thrown when a requested item cannot be sold. The message is safe to show to users. */
export class CheckoutError extends Error {
  constructor(
    message: string,
    public readonly productId?: string,
  ) {
    super(message);
    this.name = "CheckoutError";
  }
}

/**
 * Thrown when the total the shopper saw is not what would be charged (a price changed, or a
 * viewer offer started or ended). Nothing is charged; the client shows the new total.
 */
export class PriceChangedError extends CheckoutError {
  constructor(public readonly totalCents: number) {
    super("Prices changed since you last looked. Please review the new total and try again.");
    this.name = "PriceChangedError";
  }
}

export async function createOrder(userId: string, input: CheckoutInput) {
  // Merge repeated lines for the same product (the cart should not send them, but a client might).
  const quantities = new Map<string, number>();
  for (const item of input.items) {
    quantities.set(item.productId, (quantities.get(item.productId) ?? 0) + item.quantity);
  }
  const ids = [...quantities.keys()];

  return prisma.$transaction(async (tx) => {
    const products = await tx.product.findMany({
      where: { id: { in: ids } },
      select: { id: true, name: true, priceCents: true },
    });
    if (products.length !== ids.length) {
      const missing = ids.find((id) => !products.some((p) => p.id === id));
      throw new CheckoutError("A product in your cart is no longer available.", missing);
    }

    // Unit price = list price, minus a viewer offer if this shopper has one for the perfume.
    const offers = await getOffers(userId, ids, tx);
    const unit = new Map(
      products.map((p) => {
        const offer = offers.get(p.id);
        return [
          p.id,
          { cents: offer ? discountedCents(p.priceCents, offer.percent) : p.priceCents, percent: offer?.percent ?? 0 },
        ];
      }),
    );
    const totalCents = products.reduce(
      (sum, p) => sum + unit.get(p.id)!.cents * quantities.get(p.id)!,
      0,
    );
    // The shopper confirmed a total on screen: charge exactly that, or charge nothing.
    if (input.expectedTotalCents !== undefined && input.expectedTotalCents !== totalCents) {
      throw new PriceChangedError(totalCents);
    }

    for (const p of products) {
      const qty = quantities.get(p.id)!;
      // Conditional decrement: only succeeds while enough stock is left. This is atomic
      // in PostgreSQL, so concurrent checkouts cannot push stock below zero.
      const updated = await tx.product.updateMany({
        where: { id: p.id, stock: { gte: qty } },
        data: { stock: { decrement: qty } },
      });
      if (updated.count === 0) {
        throw new CheckoutError(`Not enough stock left for ${p.name}.`, p.id);
      }
    }

    return tx.order.create({
      data: {
        userId,
        status: "PAID",
        totalCents,
        shipName: input.shipping.name,
        shipLine1: input.shipping.line1,
        shipCity: input.shipping.city,
        shipPostalCode: input.shipping.postalCode,
        shipCountry: input.shipping.country,
        items: {
          create: products.map((p) => ({
            productId: p.id,
            quantity: quantities.get(p.id)!,
            // Price snapshot: later price changes do not rewrite old orders. This is the unit
            // price actually paid, after any viewer offer.
            priceCents: unit.get(p.id)!.cents,
            discountPercent: unit.get(p.id)!.percent,
          })),
        },
      },
      select: { id: true, totalCents: true, status: true },
    });
  });
}

const orderInclude = {
  items: {
    include: {
      product: { select: { slug: true, name: true, images: { take: 1, select: { url: true } } } },
    },
  },
} satisfies Prisma.OrderInclude;

export type OrderWithItems = Prisma.OrderGetPayload<{ include: typeof orderInclude }>;

/** Orders of one user, newest first. */
export function getOrdersForUser(userId: string): Promise<OrderWithItems[]> {
  return prisma.order.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
    include: orderInclude,
  });
}

/** One order, only if it belongs to the user (otherwise null, so other people's ids 404). */
export function getOrderForUser(userId: string, orderId: string) {
  return prisma.order.findFirst({ where: { id: orderId, userId }, include: orderInclude });
}
