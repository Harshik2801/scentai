import type { OrderStatus, Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { AdminError } from "@/lib/admin/errors";

/**
 * Order management (Task 4).
 *
 * Status is a small state machine. Delivered and cancelled orders are final; an order
 * cannot be cancelled once it has shipped. Cancelling puts the stock back.
 */
export const NEXT_STATUSES: Record<OrderStatus, OrderStatus[]> = {
  PENDING: ["PAID", "CANCELLED"],
  PAID: ["SHIPPED", "CANCELLED"],
  SHIPPED: ["DELIVERED"],
  DELIVERED: [],
  CANCELLED: [],
};

export const ORDER_STATUSES = Object.keys(NEXT_STATUSES) as OrderStatus[];

export function canTransition(from: OrderStatus, to: OrderStatus) {
  return NEXT_STATUSES[from].includes(to);
}

const listInclude = {
  user: { select: { email: true, name: true } },
  _count: { select: { items: true } },
} satisfies Prisma.OrderInclude;

export function listOrdersForAdmin(status?: OrderStatus) {
  return prisma.order.findMany({
    where: status ? { status } : undefined,
    orderBy: { createdAt: "desc" },
    include: listInclude,
  });
}

export function getOrderForAdmin(id: string) {
  return prisma.order.findUnique({
    where: { id },
    include: {
      user: { select: { email: true, name: true } },
      items: { include: { product: { select: { name: true, slug: true, stock: true } } } },
    },
  });
}

/**
 * Change the status. The update only matches while the order still has the status we
 * validated against (compare-and-set), so two admins clicking at once cannot both

 * cancel an order and restock it twice.
 *
 * `ownerId` is for customers cancelling their own order: the lookup then also requires
 * userId = ownerId, so someone else's order is reported as "not found" (same answer as for
 * an id that does not exist). Admins leave it out.
 */
export async function updateOrderStatus(id: string, to: OrderStatus, ownerId?: string) {
  return prisma.$transaction(async (tx) => {
    const order = await tx.order.findFirst({
      where: { id, ...(ownerId ? { userId: ownerId } : {}) },
      select: { status: true, items: { select: { productId: true, quantity: true } } },
    });
    if (!order) throw new AdminError("Order not found.", 404);
    if (order.status === to) throw new AdminError(`The order is already ${to}.`, 409);
    if (!canTransition(order.status, to)) {
      throw new AdminError(`An order that is ${order.status} cannot become ${to}.`, 409);
    }

    const updated = await tx.order.updateMany({
      where: { id, status: order.status, ...(ownerId ? { userId: ownerId } : {}) },
      data: { status: to },
    });
    if (updated.count === 0) {
      throw new AdminError("The order was changed by someone else. Reload and try again.", 409);
    }

    if (to === "CANCELLED") {
      for (const item of order.items) {
        await tx.product.update({
          where: { id: item.productId },
          data: { stock: { increment: item.quantity } },
        });
      }
    }
    return { id, status: to, restocked: to === "CANCELLED" };
  });
}
