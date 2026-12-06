import Link from "next/link";
import { CookieSettingsButton } from "@/components/cookie-banner";
import { StarRating } from "@/components/star-rating";
import { getStoreReviews, getStoreReviewSummary } from "@/lib/store-reviews";

/** Footer with the latest store (service) reviews; see /reviews for all of them. */
export async function SiteFooter() {
  const [reviews, summary] = await Promise.all([getStoreReviews(3), getStoreReviewSummary()]);

  return (
    <footer className="border-t">
      {reviews.length > 0 && (
        <section
          aria-labelledby="footer-reviews-heading"
          className="mx-auto max-w-6xl px-4 pt-8"
        >
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 id="footer-reviews-heading" className="font-heading text-lg font-semibold">
                What customers say about our service
              </h2>
              <div className="mt-1 flex items-center gap-2">
                <StarRating rating={summary.average} showValue />
                <span className="text-sm text-muted-foreground">
                  from {summary.count} review{summary.count === 1 ? "" : "s"}
                </span>
              </div>
            </div>
            <Link
              href="/reviews"
              className="text-sm font-medium underline-offset-4 hover:underline"
            >
              Read all reviews or rate our service
            </Link>
          </div>
          <ul className="mt-4 grid gap-3 sm:grid-cols-3">
            {reviews.map((r) => (
              <li key={r.id} className="rounded-lg border p-4" data-testid="footer-review">
                <StarRating rating={r.rating} size={12} />
                <p className="mt-1.5 text-sm font-medium">{r.title}</p>
                <p className="mt-1 line-clamp-3 text-sm text-muted-foreground">{r.body}</p>
                <p className="mt-2 text-xs text-muted-foreground">
                  - {r.authorName ?? "Verified customer"}
                </p>
              </li>
            ))}
          </ul>
        </section>
      )}
      <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 py-8 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
        <p>© ScentAI — AI-powered perfume boutique.</p>
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
          <span>A college project. Product imagery via Picsum Photos.</span>
          <Link href="/help" className="underline underline-offset-4 hover:text-foreground">
            Help
          </Link>
          <Link href="/privacy" className="underline underline-offset-4 hover:text-foreground">
            Privacy
          </Link>
          <CookieSettingsButton />
        </p>
      </div>
    </footer>
  );
}
