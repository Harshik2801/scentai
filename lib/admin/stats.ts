import type { OrderStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { PURCHASED_STATUSES } from "@/lib/orders";

/** Numbers for the admin dashboard (Task 4). */

export const LOW_STOCK_THRESHOLD = 5;

export async function getDashboardStats() {
  const [revenue, byStatus, lowStock, latest, products, customers, reviews, storeReviews] =
    await Promise.all([
      // Revenue counts only orders that were paid and not cancelled.
      prisma.order.aggregate({
        where: { status: { in: PURCHASED_STATUSES } },
        _sum: { totalCents: true },
      }),
      prisma.order.groupBy({ by: ["status"], _count: { _all: true } }),
      prisma.product.findMany({
        where: { stock: { lte: LOW_STOCK_THRESHOLD } },
        orderBy: [{ stock: "asc" }, { name: "asc" }],
        select: { id: true, name: true, stock: true },
      }),
      prisma.order.findMany({
        orderBy: { createdAt: "desc" },
        take: 5,
        include: { user: { select: { email: true } } },
      }),
      prisma.product.count(),
      prisma.user.count({ where: { role: "CUSTOMER" } }),
      prisma.review.count(),
      prisma.storeReview.count(),
    ]);

  const ordersByStatus = Object.fromEntries(
    byStatus.map((g) => [g.status, g._count._all]),
  ) as Partial<Record<OrderStatus, number>>;

  return {
    revenueCents: revenue._sum.totalCents ?? 0,
    orderCount: byStatus.reduce((n, g) => n + g._count._all, 0),
    ordersByStatus,
    lowStock,
    latest,
    products,
    customers,
    reviews,
    storeReviews,
  };
}
