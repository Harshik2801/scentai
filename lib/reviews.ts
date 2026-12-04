import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { PURCHASED_STATUSES } from "@/lib/orders";
import type { ReviewInput } from "@/lib/validation";

/**
 * Reviews (Task 3). Rules:
 * - only signed-in users who bought the product (an order with status PAID, SHIPPED or
 *   DELIVERED that contains it) may review it;
 * - one review per user per product, enforced by @@unique([productId, authorId]);
 * - Product.rating is recalculated from all its reviews in the same transaction.
 */

export type ReviewEligibility =
  | { status: "signed-out" }
  | { status: "not-purchased" }
  | { status: "already-reviewed" }
  | { status: "can-review" };

export async function getReviewEligibility(
  userId: string | undefined,
  productId: string,
): Promise<ReviewEligibility> {
  if (!userId) return { status: "signed-out" };

  const [existing, purchase] = await Promise.all([
    prisma.review.findUnique({
      where: { productId_authorId: { productId, authorId: userId } },
      select: { id: true },
    }),
    prisma.orderItem.findFirst({
      where: { productId, order: { userId, status: { in: PURCHASED_STATUSES } } },
      select: { id: true },
    }),
  ]);
  if (existing) return { status: "already-reviewed" };
  if (!purchase) return { status: "not-purchased" };
  return { status: "can-review" };
}

/**
 * Insert the review and refresh the product's average rating.
 * A duplicate review raises Prisma error P2002 (unique constraint); the caller maps it to 409.
 */
export async function createReview(
  user: { id: string; name: string | null },
  productId: string,
  input: ReviewInput,
) {
  return prisma.$transaction(async (tx) => {
    const review = await tx.review.create({
      data: {
        productId,
        authorId: user.id,
        authorName: user.name,
        rating: input.rating,
        title: input.title,
        body: input.body,
      },
    });
    await refreshProductRating(tx, productId);
    return review;
  });
}

/**
 * Set Product.rating to the average of its reviews, one decimal place (e.g. 4.3).
 * 0 when no reviews are left. Call inside the transaction that added or removed a review.
 */
export async function refreshProductRating(tx: Prisma.TransactionClient, productId: string) {
  const agg = await tx.review.aggregate({ where: { productId }, _avg: { rating: true } });
  const rating = Math.round((agg._avg.rating ?? 0) * 10) / 10;
  await tx.product.update({ where: { id: productId }, data: { rating } });
  return rating;
}