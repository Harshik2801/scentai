import { ApplyPriceButton, RetrainButton } from "@/components/admin/pricing-buttons";
import { Badge } from "@/components/ui/badge";
import { formatDate, formatPrice } from "@/lib/format";
import { getPricingFacts, getRecentPriceChanges, getSuggestions, getViewsByDevice } from "@/lib/pricing";
import { cn } from "@/lib/utils";

export const metadata = { title: "Pricing" };

const signedPct = (n: number) => `${n > 0 ? "+" : ""}${n}%`;

const FACTOR_STYLE = (pct: number) =>
  pct > 0 ? "text-emerald-700 dark:text-emerald-400" : "text-rose-700 dark:text-rose-400";

export default async function AdminPricingPage() {
  const facts = await getPricingFacts();
  const [result, devices, changes] = await Promise.all([
    getSuggestions(facts),
    getViewsByDevice(),
    getRecentPriceChanges(),
  ]);
  const factsById = new Map(facts.map((f) => [f.productId, f]));
  const rows = result.ok
    ? [...result.suggestions].sort((a, b) => Math.abs(b.changePct) - Math.abs(a.changePct) || a.name.localeCompare(b.name))
    : [];
  const deviceTotal = devices.reduce((s, d) => s + d.views, 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-heading text-2xl font-semibold">Dynamic pricing</h1>
          <p className="text-sm text-muted-foreground">
            AI-suggested prices. Nothing changes until you press Apply, and every shopper on every
            device sees the same price.
          </p>
        </div>
        <RetrainButton />
      </div>

      <p className="rounded-lg border bg-muted/40 p-3 text-xs text-muted-foreground" data-testid="pricing-note">
        The sales history and competitor prices behind these suggestions are <strong>simulated</strong>:
        the shop does not have enough real orders yet. Real inputs are the current price, cost, stock
        and page views. Suggested prices never go below cost x 1.4 or more than 25% above the current price.
      </p>

      {!result.ok && (
        <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {result.error}
        </p>
      )}

      {result.ok && (
        <section aria-labelledby="pr-model" className="grid gap-4 md:grid-cols-3">
          <div className="rounded-xl border p-4 md:col-span-2" data-testid="pricing-model">
            <h2 id="pr-model" className="text-sm text-muted-foreground">
              Demand model (Random Forest)
            </h2>
            <p className="mt-1 text-sm">
              Average error on unseen days:{" "}
              <strong>{result.model.maeTest} units/day</strong> (RMSE {result.model.rmseTest}). A naive
              guess of &quot;same as last week&quot; is off by {result.model.baselineMae}.
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              Trained {formatDate(new Date(result.model.trainedAt))} on {result.model.trainRows} days of
              simulated sales for {result.model.products} perfumes; tested on {result.model.testRows} newer days.
            </p>
          </div>
          <div className="rounded-xl border p-4" data-testid="pricing-devices">
            <h2 className="text-sm text-muted-foreground">Page views by device, last 7 days</h2>
            {deviceTotal === 0 ? (
              <p className="mt-1 text-sm text-muted-foreground">No views recorded yet.</p>
            ) : (
              <ul className="mt-1 space-y-0.5 text-sm">
                {devices.map((d) => (
                  <li key={d.device} className="flex justify-between capitalize">
                    <span>{d.device}</span>
                    <span>
                      {d.views} ({Math.round((d.views / deviceTotal) * 100)}%)
                    </span>
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-2 text-xs text-muted-foreground">Analytics only. It does not affect prices.</p>
          </div>
        </section>
      )}

      {result.ok && (
        <section aria-labelledby="pr-list" className="space-y-2">
          <h2 id="pr-list" className="font-heading text-lg font-semibold">
            Suggestions
          </h2>
          <p className="text-xs text-muted-foreground">Biggest suggested changes first. Open a row to see why.</p>
          <div className="space-y-2">
            {rows.map((s) => {
              const f = factsById.get(s.productId);
              const unchanged = s.suggestedPriceCents === s.currentPriceCents;
              return (
                <details key={s.productId} data-testid="pricing-row" className="rounded-xl border">
                  <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-5 gap-y-2 p-3">
                    <div className="min-w-44 flex-1">
                      <p className="font-medium" data-testid="pricing-name">
                        {s.name}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {f ? `${f.stock} in stock · ${f.views24h} views today` : ""}
                      </p>
                    </div>
                    <div className="text-sm">
                      <span className="text-muted-foreground">Now </span>
                      <span data-testid="pricing-current">{formatPrice(s.currentPriceCents)}</span>
                    </div>
                    <div className="text-sm">
                      <span className="text-muted-foreground">Suggested </span>
                      <strong data-testid="pricing-suggested">{formatPrice(s.suggestedPriceCents)}</strong>{" "}
                      <span
                        className={cn("text-xs font-medium", unchanged ? "text-muted-foreground" : FACTOR_STYLE(s.changePct))}
                        data-testid="pricing-change"
                      >
                        {unchanged ? "no change" : `${s.changePct > 0 ? "+" : ""}${s.changePct}%`}
                      </span>
                    </div>
                    <Badge variant="outline" title="How sure the model is, from its error on unseen days">
                      {Math.round(s.confidence * 100)}% confident
                    </Badge>
                    <div className="ml-auto">
                      {unchanged ? (
                        <span className="text-xs text-muted-foreground">Keep price</span>
                      ) : (
                        <ApplyPriceButton
                          productId={s.productId}
                          name={s.name}
                          priceCents={s.suggestedPriceCents}
                          reason={s.factors.map((x) => x.text).join("; ")}
                        />
                      )}
                    </div>
                  </summary>
                  <div className="space-y-2 border-t p-3 text-sm">
                    {s.factors.length === 0 ? (
                      <p className="text-muted-foreground">Nothing pushes the price up or down right now.</p>
                    ) : (
                      <ul className="space-y-1">
                        {s.factors.map((x) => (
                          <li key={x.factor} className={cn(FACTOR_STYLE(x.deltaPct))}>
                            {x.text}
                          </li>
                        ))}
                      </ul>
                    )}
                    {s.boundsNote && <p className="text-xs text-muted-foreground">{s.boundsNote}.</p>}
                    {s.expectedRevenueChangePct != null && (
                      <p className="text-xs text-muted-foreground" data-testid="pricing-effect">
                        Expected effect per day (estimate): revenue {signedPct(s.expectedRevenueChangePct)}
                        {s.expectedProfitChangePct != null && <>, profit {signedPct(s.expectedProfitChangePct)}</>}.
                      </p>
                    )}
                    {s.minPriceCents > 0 && (
                      <p className="text-xs text-muted-foreground" data-testid="pricing-floor">
                        Lowest allowed price {formatPrice(s.minPriceCents)} (cost x 1.4), so every sale still
                        makes a profit.
                      </p>
                    )}
                    <p className="text-xs text-muted-foreground">
                      Forecast {s.forecastUnitsPerDay} units/day vs {s.baselineUnitsPerDay} usual (
                      {s.demandRatio}x). Price sensitivity {s.elasticity}. Competitor price (simulated){" "}
                      {formatPrice(s.competitorPriceCents)}.
                    </p>
                  </div>
                </details>
              );
            })}
          </div>
        </section>
      )}

      <section aria-labelledby="pr-changes" className="space-y-2">
        <h2 id="pr-changes" className="font-heading text-lg font-semibold">
          Recent price changes
        </h2>
        {changes.length === 0 ? (
          <p className="text-sm text-muted-foreground">No price has been changed from this page yet.</p>
        ) : (
          <ul className="divide-y rounded-xl border text-sm" data-testid="price-changes">
            {changes.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 p-3">
                <span>
                  <strong>{c.product.name}</strong> {formatPrice(c.oldPriceCents)} to {formatPrice(c.newPriceCents)}
                </span>
                <span className="text-xs text-muted-foreground">
                  {formatDate(c.createdAt)} · {c.user?.name ?? c.user?.email ?? "Admin"}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
