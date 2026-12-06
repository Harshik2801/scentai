import Link from "next/link";
import { listProductReviewsForAdmin, listStoreReviewsForAdmin } from "@/lib/admin/reviews";
import { formatDate } from "@/lib/format";
import { parsePageParam } from "@/lib/paging";
import { DeleteReviewButton } from "@/components/admin/delete-review-button";
import { ServerPager } from "@/components/server-pager";
import { StarRating } from "@/components/star-rating";
import { cn } from "@/lib/utils";

export const metadata = { title: "Reviews" };

type Row = {
  id: string;
  rating: number;
  title: string;
  body: string;
  createdAt: Date;
  who: string;
  about?: { name: string; slug: string };
};

export default async function AdminReviewsPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const params = await searchParams;
  const tab = params.tab === "store" ? "store" : "product";
  const requestedPage = parsePageParam(params.page);

  // Only one page of reviews is read from the database, however many reviews exist.
  let rows: Row[];
  let info;
  if (tab === "product") {
    const result = await listProductReviewsForAdmin(requestedPage);
    info = result.info;
    rows = result.rows.map((r) => ({
      id: r.id,
      rating: r.rating,
      title: r.title,
      body: r.body,
      createdAt: r.createdAt,
      who: r.authorName ?? r.author?.email ?? "Sample review",
      about: r.product,
    }));
  } else {
    const result = await listStoreReviewsForAdmin(requestedPage);
    info = result.info;
    rows = result.rows.map((r) => ({
      id: r.id,
      rating: r.rating,
      title: r.title,
      body: r.body,
      createdAt: r.createdAt,
      who: r.authorName ?? r.author?.email ?? "Sample review",
    }));
  }

  const tabs = [
    { key: "product", label: "Perfume reviews", href: "/admin/reviews" },
    { key: "store", label: "Store reviews", href: "/admin/reviews?tab=store" },
  ];

  /** URL of page n of the current tab (page 1 has no ?page=). */
  const hrefFor = (n: number) => {
    const query = new URLSearchParams();
    if (tab === "store") query.set("tab", "store");
    if (n > 1) query.set("page", String(n));
    const qs = query.toString();
    return qs ? `/admin/reviews?${qs}` : "/admin/reviews";
  };

  return (
    <div className="space-y-4">
      <h1 className="font-heading text-2xl font-semibold">Reviews</h1>
      <nav aria-label="Review type" className="flex gap-1.5">
        {tabs.map((t) => (
          <Link
            key={t.key}
            href={t.href}
            aria-current={tab === t.key ? "page" : undefined}
            className={cn(
              "rounded-full border px-3 py-1 text-sm",
              tab === t.key ? "bg-foreground text-background" : "hover:bg-muted",
            )}
          >
            {t.label}
          </Link>
        ))}
      </nav>
      <p className="text-sm text-muted-foreground">
        {info.total} review(s). Deleting a perfume review recalculates that perfume&apos;s rating.
      </p>

      <ul className="space-y-3">
        {rows.map((r) => (
          <li key={r.id} className="rounded-xl border p-4" data-testid="admin-review">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <StarRating rating={r.rating} size={12} />
                  <span className="text-xs text-muted-foreground">
                    {formatDate(r.createdAt)} · {r.who}
                  </span>
                </div>
                {r.about && (
                  <Link
                    href={`/products/${r.about.slug}`}
                    className="text-xs text-muted-foreground hover:underline"
                  >
                    {r.about.name}
                  </Link>
                )}
                <p className="font-medium">{r.title}</p>
                <p className="text-sm text-muted-foreground">{r.body}</p>
              </div>
              <DeleteReviewButton kind={tab} id={r.id} title={r.title} />
            </div>
          </li>
        ))}
      </ul>
      <ServerPager info={info} label="reviews" hrefFor={hrefFor} />
    </div>
  );
}
