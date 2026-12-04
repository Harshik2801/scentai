import { getInsights } from "@/lib/sentiment";
import { formatDate } from "@/lib/format";
import { AnalyzeAllButton, AnalyzeButton } from "@/components/admin/analyze-buttons";
import { PagedList } from "@/components/paged-list";
import { SentimentBar } from "@/components/sentiment-bar";
import { StarRating } from "@/components/star-rating";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

export const metadata = { title: "Insights" };

const SENTIMENT_STYLE = {
  positive: "text-emerald-700 dark:text-emerald-400",
  mixed: "text-amber-700 dark:text-amber-400",
  negative: "text-rose-700 dark:text-rose-400",
} as const;

export default async function AdminInsightsPage() {
  const insights = await getInsights();
  const pending = insights.rows
    .filter((r) => r.reviewCount > 0 && (r.sentiment === null || r.outdated))
    .map((r) => r.id);
  const reviewsAnalysed = insights.totals.positive + insights.totals.mixed + insights.totals.negative;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-heading text-2xl font-semibold">Review insights</h1>
          <p className="text-sm text-muted-foreground">
            AI analysis of customer reviews. Customers see the summary on each product page.
          </p>
        </div>
        <AnalyzeAllButton productIds={pending} />
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <section className="rounded-xl border p-4" aria-labelledby="ins-coverage">
          <h2 id="ins-coverage" className="text-sm text-muted-foreground">
            Perfumes analysed
          </h2>
          <p className="mt-1 font-heading text-2xl font-semibold" data-testid="insights-coverage">
            {insights.analyzed} / {insights.total}
          </p>
          {insights.outdated > 0 && (
            <p className="text-xs text-muted-foreground">
              {insights.outdated} outdated (reviews changed since the last analysis)
            </p>
          )}
        </section>
        <section className="rounded-xl border p-4 md:col-span-2" aria-labelledby="ins-overall">
          <h2 id="ins-overall" className="text-sm text-muted-foreground">
            All analysed reviews ({reviewsAnalysed})
          </h2>
          {reviewsAnalysed > 0 ? (
            <SentimentBar breakdown={insights.totals} className="mt-3" />
          ) : (
            <p className="mt-2 text-sm text-muted-foreground">Nothing analysed yet.</p>
          )}
        </section>
      </div>

      {insights.topIssues.length > 0 && (
        <section aria-labelledby="ins-issues" className="space-y-2">
          <h2 id="ins-issues" className="font-heading text-lg font-semibold">
            Most mentioned themes
          </h2>
          <ul className="flex flex-wrap gap-2">
            {insights.topIssues.map((i) => (
              <li key={i.issue}>
                <Badge variant="outline" className={cn("gap-1", SENTIMENT_STYLE[i.sentiment])}>
                  {i.issue}
                  <span className="text-muted-foreground">
                    {i.count} mentions in {i.products} perfume{i.products === 1 ? "" : "s"}
                  </span>
                </Badge>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby="ins-products" className="space-y-2">
        <h2 id="ins-products" className="font-heading text-lg font-semibold">
          By perfume
        </h2>
        <p className="text-xs text-muted-foreground">
          Perfumes with the most negative reviews come first. Theme numbers count the reviews that mention a theme.
        </p>
        <div className="space-y-3">
          {insights.rows.map((r) => (
            <details
              key={r.id}
              data-testid="insight-row"
              className="group rounded-xl border"
            >
              <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-4 gap-y-2 p-3">
                <div className="min-w-44 flex-1">
                  <p className="font-medium">{r.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {r.brand} · {r.reviewCount} review{r.reviewCount === 1 ? "" : "s"}
                  </p>
                </div>
                <div className="w-48">
                  {r.sentiment ? (
                    <SentimentBar breakdown={r.sentiment.breakdown} showLegend={false} />
                  ) : (
                    <span className="text-xs text-muted-foreground">Not analysed</span>
                  )}
                </div>
                <div className="flex flex-wrap gap-1">
                  {r.sentiment?.issues.slice(0, 3).map((i) => (
                    <Badge key={i.issue} variant="outline" className={cn(SENTIMENT_STYLE[i.sentiment])}>
                      {i.issue}
                    </Badge>
                  ))}
                  {r.outdated && <Badge variant="secondary">Outdated</Badge>}
                </div>
                <div className="ml-auto">
                  <AnalyzeButton productId={r.id} name={r.name} analyzed={r.sentiment !== null} />
                </div>
              </summary>
              {r.sentiment && (
                <div className="space-y-3 border-t p-3 text-sm">
                  <p>{r.sentiment.summary}</p>
                  <SentimentBar breakdown={r.sentiment.breakdown} />
                  <p className="text-xs text-muted-foreground">
                    Analysed {formatDate(r.sentiment.analyzedAt)} from {r.sentiment.reviewCount} review
                    {r.sentiment.reviewCount === 1 ? "" : "s"}.
                  </p>
                  <PagedList as="ul" label="reviews" className="divide-y rounded-lg border">
                    {r.reviews.map((rev) => {
                      const a = r.sentiment!.reviewAnalyses.find((x) => x.reviewId === rev.id);
                      return (
                        <li key={rev.id} className="space-y-1 p-2.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <StarRating rating={rev.rating} />
                            <span className="font-medium">{rev.title}</span>
                            {a ? (
                              <span className={cn("text-xs font-medium capitalize", SENTIMENT_STYLE[a.sentiment])}>
                                {a.sentiment}
                              </span>
                            ) : (
                              <span className="text-xs text-muted-foreground">not analysed</span>
                            )}
                          </div>
                          <p className="text-muted-foreground">{rev.body}</p>
                          {a && a.keyPoints.length > 0 && (
                            <p className="text-xs">Key points: {a.keyPoints.join(" · ")}</p>
                          )}
                          {a && a.themes.length > 0 && (
                            <p className="flex flex-wrap gap-1 text-xs">
                              {a.themes.map((t) => (
                                <span
                                  key={t.theme}
                                  className={cn("rounded border px-1.5 py-0.5", SENTIMENT_STYLE[t.sentiment])}
                                >
                                  {t.theme}
                                </span>
                              ))}
                            </p>
                          )}
                        </li>
                      );
                    })}
                  </PagedList>
                </div>
              )}
            </details>
          ))}
        </div>
      </section>
    </div>
  );
}
