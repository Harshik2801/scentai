import { prisma } from "@/lib/prisma";
import { refreshProductRating } from "@/lib/reviews";
import { AdminError } from "@/lib/admin/errors";

/** Review moderation (Task 4): admins can list and delete perfume and store reviews. */

export function listProductReviewsForAdmin() {
  return prisma.review.findMany({
    orderBy: { createdAt: "desc" },
    include: {
      product: { select: { name: true, slug: true } },
      author: { select: { email: true } },
    },
  });
}

export function listStoreReviewsForAdmin() {
  return prisma.storeReview.findMany({
    orderBy: { createdAt: "desc" },
    include: { author: { select: { email: true } } },
  });
}

/** Delete a perfume review and recalculate that perfume's average rating. */
export async function deleteProductReview(id: string) {
  return prisma.$transaction(async (tx) => {
    const review = await tx.review.findUnique({ where: { id }, select: { productId: true } });
    if (!review) throw new AdminError("Review not found.", 404);
    await tx.review.delete({ where: { id } });
    const rating = await refreshProductRating(tx, review.productId);
    return { productId: review.productId, rating };
  });
}

export async function deleteStoreReview(id: string) {
  const deleted = await prisma.storeReview.deleteMany({ where: { id } });
  if (deleted.count === 0) throw new AdminError("Review not found.", 404);
}
