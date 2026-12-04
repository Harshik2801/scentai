import { StarRating } from "@/components/star-rating";
import { formatDate } from "@/lib/format";
import type { ProductView } from "@/lib/products";
import type { ReviewEligibility } from "@/lib/reviews";
import { ReviewForm } from "@/components/review-form";
import { PagedList } from "@/components/paged-list";

export function ReviewsSection({
  product,
  eligibility,
}: {
  product: ProductView;
  eligibility: ReviewEligibility;
}) {
  const reviews = product.reviews;
  const avg = reviews.length
    ? reviews.reduce((s, r) => s + r.rating, 0) / reviews.length
    : product.rating;

  return (
    <section className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="font-heading text-lg font-semibold">Customer reviews</h2>
        <div className="flex items-center gap-2">
          <StarRating rating={avg} showValue />
          <span className="text-sm text-muted-foreground">({reviews.length})</span>
        </div>
      </div>

      <ReviewForm target={{ kind: "product", slug: product.slug }} eligibility={eligibility} />

      {reviews.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No reviews yet. Be the first to share your impression.
        </p>
      ) : (
        <PagedList label="reviews" className="space-y-3">
          {reviews.map((r) => (
            <article key={r.id} className="rounded-lg border p-4">
              <div className="flex items-center justify-between">
                <StarRating rating={r.rating} size={12} />
                <span className="text-xs text-muted-foreground">
                  {formatDate(r.createdAt)}
                </span>
              </div>
              <p className="mt-1.5 font-medium">{r.title}</p>
              <p className="text-sm text-muted-foreground">{r.body}</p>
              <p className="mt-1.5 text-xs text-muted-foreground">
                — {r.authorName ?? "Anonymous"}
              </p>
            </article>
          ))}
        </PagedList>
      )}
    </section>
  );
}
