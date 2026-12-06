import { prisma } from "@/lib/prisma";
import { canTransition } from "@/lib/admin/orders";
import { discountedCents, getOffers } from "@/lib/offers";

/**
 * What the chatbot may know about the signed-in customer, and how the actions it proposes are
 * checked before the browser sees them.
 *
 * Security rules this file enforces:
 * - The user id ONLY comes from the session (see app/api/chatbot/route.ts), never from the
 *   request body, so a customer cannot ask about someone else's account.
 * - Every database read here is filtered by that user id.
 * - Only the 10 newest orders are sent, with no address, email or payment data.
 * - A proposed action is a suggestion. It is re-checked here against the database, and the
 *   buttons it creates call the normal authenticated endpoints, which check again.
 */

export const MAX_ORDERS_IN_CHAT = 10;

/** Short order number shown to the customer (the same one as on the orders page). */
export const orderNumber = (id: string) => id.slice(-8).toUpperCase();

export type OrderContext = {
  id: string;
  number: string;
  status: "PENDING" | "PAID" | "SHIPPED" | "DELIVERED" | "CANCELLED";
  placedOn: string;
  totalCents: number;
  items: { name: string; quantity: number }[];
  cancellable: boolean;
};

export type AccountContext = {
  signedIn: boolean;
  ordersUnavailable?: boolean;
  orders: OrderContext[];
};

export const SIGNED_OUT: AccountContext = { signedIn: false, orders: [] };

/** The customer's own newest orders. Never throws: a database problem is reported in the result. */
export async function loadAccount(userId: string): Promise<AccountContext> {
  try {
    const rows = await prisma.order.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      take: MAX_ORDERS_IN_CHAT,
      select: {
        id: true,
        status: true,
        totalCents: true,
        createdAt: true,
        items: { select: { quantity: true, product: { select: { name: true } } } },
      },
    });
    return {
      signedIn: true,
      orders: rows.map((o) => ({
        id: o.id,
        number: orderNumber(o.id),
        status: o.status,
        placedOn: o.createdAt.toISOString().slice(0, 10),
        totalCents: o.totalCents,
        items: o.items.map((i) => ({ name: i.product.name, quantity: i.quantity })),
        // The same rule the cancel endpoint enforces.
        cancellable: canTransition(o.status, "CANCELLED"),
      })),
    };
  } catch (err) {
    console.error("[chatbot] could not load orders:", (err as Error).message);
    return { signedIn: true, ordersUnavailable: true, orders: [] };
  }
}

// ---- Actions ---------------------------------------------------------------------------------

/** What the AI service proposes (ids already come from our own data, see rag/generation.py). */
export type ProposedAction = {
  type: "add_to_cart" | "order" | "cancel_order";
  productSlug: string;
  orderId: string;
  quantity: number;
};

export type Shipping = {
  name: string;
  line1: string;
  city: string;
  postalCode: string;
  country: string;
};

export type ActionProduct = {
  id: string;
  slug: string;
  name: string;
  /** Price this customer would pay now (list price, minus a viewer offer if they have one). */
  priceCents: number;
  image: string;
  maxQuantity: number;
};

/** What the widget renders as a confirm button or card. */
export type ChatAction =
  | { type: "add_to_cart"; product: ActionProduct; quantity: number }
  | {
      type: "order";
      product: ActionProduct;
      quantity: number;
      /** False: the card shows "Sign in to order" instead of the form. */
      signedIn: boolean;
      shipping: Shipping;
    }
  | {
      type: "cancel_order";
      order: { id: string; number: string; totalCents: number; summary: string };
    };

const EMPTY_SHIPPING: Shipping = { name: "", line1: "", city: "", postalCode: "", country: "" };
const MAX_QUANTITY = 5;

async function lastShipping(userId: string, fallbackName: string): Promise<Shipping> {
  const last = await prisma.order.findFirst({
    where: { userId },
    orderBy: { createdAt: "desc" },
    select: { shipName: true, shipLine1: true, shipCity: true, shipPostalCode: true, shipCountry: true },
  });
  if (!last) return { ...EMPTY_SHIPPING, name: fallbackName };
  return {
    name: last.shipName,
    line1: last.shipLine1,
    city: last.shipCity,
    postalCode: last.shipPostalCode,
    country: last.shipCountry,
  };
}

/**
 * Check each proposed action and turn it into something the widget can show. Anything that
 * does not hold up (unknown or out-of-stock perfume, an order that is not the customer's or
 * cannot be cancelled) is dropped.
 */
export async function resolveActions(
  proposed: ProposedAction[],
  user: { id: string; name?: string | null } | null,
  account: AccountContext,
): Promise<ChatAction[]> {
  const result: ChatAction[] = [];
  try {
    const slugs = [...new Set(proposed.filter((a) => a.type !== "cancel_order").map((a) => a.productSlug))];
    const products = slugs.length
      ? await prisma.product.findMany({
          where: { slug: { in: slugs } },
          select: {
            id: true,
            slug: true,
            name: true,
            priceCents: true,
            stock: true,
            images: { take: 1, select: { url: true } },
          },
        })
      : [];
    const offers = user && products.length ? await getOffers(user.id, products.map((p) => p.id)) : new Map();
    let shipping: Shipping | null = null;

    for (const action of proposed) {
      if (action.type === "cancel_order") {
        // Only an order from THIS customer's own list that can still be cancelled.
        const order = user ? account.orders.find((o) => o.id === action.orderId && o.cancellable) : undefined;
        if (!order) continue;
        // Read it again from the database, filtered by user: the list may be a few seconds old.
        const fresh = await prisma.order.findFirst({
          where: { id: order.id, userId: user!.id },
          select: { status: true },
        });
        if (!fresh || !canTransition(fresh.status, "CANCELLED")) continue;
        result.push({
          type: "cancel_order",
          order: {
            id: order.id,
            number: order.number,
            totalCents: order.totalCents,
            summary: order.items.map((i) => `${i.quantity} x ${i.name}`).join(", "),
          },
        });
        continue;
      }

      const product = products.find((p) => p.slug === action.productSlug);
      if (!product || product.stock <= 0) continue;
      const offer = offers.get(product.id);
      const view: ActionProduct = {
        id: product.id,
        slug: product.slug,
        name: product.name,
        priceCents: offer ? discountedCents(product.priceCents, offer.percent) : product.priceCents,
        image: product.images[0]?.url ?? "",
        maxQuantity: Math.min(product.stock, MAX_QUANTITY),
      };
      const quantity = Math.max(1, Math.min(action.quantity, view.maxQuantity));
      if (action.type === "add_to_cart") {
        result.push({ type: "add_to_cart", product: view, quantity });
      } else if (!user) {
        result.push({ type: "order", product: view, quantity, signedIn: false, shipping: EMPTY_SHIPPING });
      } else {
        shipping ??= await lastShipping(user.id, user.name ?? "");
        result.push({ type: "order", product: view, quantity, signedIn: true, shipping });
      }
    }
  } catch (err) {
    console.error("[chatbot] could not prepare actions:", (err as Error).message);
    return [];
  }
  return result;
}
