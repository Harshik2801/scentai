import { SparklesIcon } from "lucide-react";
import { SentimentBar } from "@/components/sentiment-bar";
import { Badge } from "@/components/ui/badge";
import type { SentimentView } from "@/lib/sentiment-types";

const mentions = (count: number, total: number) =>
  `Mentioned in ${count} of ${total} review${total === 1 ? "" : "s"}`;

/**
 * "What customers say": the stored AI analysis of a product's reviews, shown to everyone.
 * Renders nothing when the product has no analysis or no reviews.
 */
export function SentimentSummary({ sentiment }: { sentiment: SentimentView | null }) {
  if (!sentiment || sentiment.reviewCount === 0) return null;
  const { breakdown } = sentiment;
  const analysed = breakdown.positive + breakdown.mixed + breakdown.negative;
  if (analysed === 0) return null;

  const praised = sentiment.issues.filter((i) => i.sentiment === "positive");
  const concerns = sentiment.issues.filter((i) => i.sentiment !== "positive");

  return (
    <section
      aria-labelledby="sentiment-heading"
      data-testid="sentiment-summary"
      className="rounded-xl border bg-muted/30 p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="sentiment-heading" className="font-heading text-xl font-semibold">
          What customers say
        </h2>
        <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
          <SparklesIcon className="size-3.5" aria-hidden />
          AI summary of {analysed} review{analysed === 1 ? "" : "s"}
        </span>
      </div>
      <p className="mt-3 text-sm leading-relaxed">{sentiment.summary}</p>
      <SentimentBar breakdown={breakdown} className="mt-4" />
      {(praised.length > 0 || concerns.length > 0) && (
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          {praised.length > 0 && (
            <div>
              <p className="text-sm font-medium">Often praised</p>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {praised.map((i) => (
                  <Badge key={i.issue} variant="secondary" title={mentions(i.count, analysed)}>
                    {i.issue} ({i.count})
                  </Badge>
                ))}
              </div>
            </div>
          )}
          {concerns.length > 0 && (
            <div>
              <p className="text-sm font-medium">Common concerns</p>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {concerns.map((i) => (
                  <Badge key={i.issue} variant="outline" title={mentions(i.count, analysed)}>
                    {i.issue} ({i.count})
                  </Badge>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
      {(praised.length > 0 || concerns.length > 0) && (
        <p className="mt-3 text-xs text-muted-foreground">
          Numbers show how many reviews mention each topic. One review can mention several.
        </p>
      )}
    </section>
  );
}
