import { auth } from "@/auth";
import { PagedList } from "@/components/paged-list";
import { ReviewForm } from "@/components/review-form";
import { StarRating } from "@/components/star-rating";
import { formatDate } from "@/lib/format";
import type { ReviewEligibility } from "@/lib/reviews";
import {
  getStoreReviewEligibility,
  getStoreReviews,
  getStoreReviewSummary,
} from "@/lib/store-reviews";

export const metadata = {
  title: "Customer reviews",
  description: "What customers say about ScentAI's service, delivery and support.",
};

export default async function StoreReviewsPage() {
  const [session, reviews, summary] = await Promise.all([
    auth(),
    getStoreReviews(),
    getStoreReviewSummary(),
  ]);

  let eligibility: ReviewEligibility = { status: "signed-out" };
  try {
    eligibility = await getStoreReviewEligibility(session?.user?.id);
  } catch {
    // Database unavailable (sample-data mode): show the reviews without the form.
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-8">
      <div>
        <h1 className="font-heading text-3xl font-semibold">Customer satisfaction</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Reviews of our service: delivery, packaging and support. For a perfume itself, see
          the reviews on its product page.
        </p>
        <div className="mt-3 flex items-center gap-2">
          <StarRating rating={summary.average} showValue />
          <span className="text-sm text-muted-foreground">
            from {summary.count} review{summary.count === 1 ? "" : "s"}
          </span>
        </div>
      </div>

      <ReviewForm target={{ kind: "store" }} eligibility={eligibility} />

      <PagedList label="reviews" className="space-y-3">
        {reviews.map((r) => (
          <article key={r.id} className="rounded-lg border p-4" data-testid="store-review">
            <div className="flex items-center justify-between">
              <StarRating rating={r.rating} size={12} />
              <span className="text-xs text-muted-foreground">{formatDate(r.createdAt)}</span>
            </div>
            <p className="mt-1.5 font-medium">{r.title}</p>
            <p className="text-sm text-muted-foreground">{r.body}</p>
            <p className="mt-1.5 text-xs text-muted-foreground">
              - {r.authorName ?? "Verified customer"}
            </p>
          </article>
        ))}
      </PagedList>
    </div>
  );
}
