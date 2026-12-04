import { breakdownPercentages, type SentimentView } from "@/lib/sentiment-types";
import { cn } from "@/lib/utils";

const SEGMENTS = [
  { key: "positive", label: "Positive", bar: "bg-emerald-500" },
  { key: "mixed", label: "Mixed", bar: "bg-amber-400" },
  { key: "negative", label: "Negative", bar: "bg-rose-500" },
] as const;

/** Stacked bar of positive / mixed / negative reviews, with a text description for screen readers. */
export function SentimentBar({
  breakdown,
  showLegend = true,
  className,
}: {
  breakdown: SentimentView["breakdown"];
  showLegend?: boolean;
  className?: string;
}) {
  const pct = breakdownPercentages(breakdown);
  const total = breakdown.positive + breakdown.mixed + breakdown.negative;
  const description = `${breakdown.positive} positive, ${breakdown.mixed} mixed, ${breakdown.negative} negative of ${total} reviews`;
  return (
    <div className={className}>
      <div
        role="img"
        aria-label={description}
        className="flex h-2.5 w-full overflow-hidden rounded-full bg-muted"
      >
        {SEGMENTS.map((s) =>
          pct[s.key] > 0 ? (
            <div key={s.key} className={cn(s.bar)} style={{ width: `${pct[s.key]}%` }} />
          ) : null,
        )}
      </div>
      {showLegend && (
        <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
          {SEGMENTS.map((s) => (
            <li key={s.key} className="flex items-center gap-1.5">
              <span className={cn("size-2 rounded-full", s.bar)} aria-hidden />
              {s.label} {breakdown[s.key]} ({pct[s.key]}%)
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
