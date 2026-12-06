import { prisma } from "@/lib/prisma";
import { refreshProductRating } from "@/lib/reviews";
import { AdminError } from "@/lib/admin/errors";
import { DEFAULT_PAGE_SIZE, pageInfo } from "@/lib/paging";

/**
 * Review moderation (Task 4): admins can list and delete perfume and store reviews.
 *
 * The lists are paged IN THE DATABASE (skip/take), so only one page is loaded and sent however
 * many reviews exist. `requestedPage` comes from ?page= and is moved back to the last page when
 * it is past the end.
 */
export async function listProductReviewsForAdmin(requestedPage = 1, pageSize = DEFAULT_PAGE_SIZE) {
  const total = await prisma.review.count();
  const info = pageInfo(requestedPage, total, pageSize);
  const rows = await prisma.review.findMany({
    // id as a tie-breaker keeps the order stable when reviews share a timestamp
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    skip: info.skip,
    take: pageSize,
    include: {
      product: { select: { name: true, slug: true } },
      author: { select: { email: true } },
    },
  });
  return { rows, info };
}

export async function listStoreReviewsForAdmin(requestedPage = 1, pageSize = DEFAULT_PAGE_SIZE) {
  const total = await prisma.storeReview.count();
  const info = pageInfo(requestedPage, total, pageSize);
  const rows = await prisma.storeReview.findMany({
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    skip: info.skip,
    take: pageSize,
    include: { author: { select: { email: true } } },
  });
  return { rows, info };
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
