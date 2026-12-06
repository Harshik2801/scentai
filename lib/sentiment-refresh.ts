import { after } from "next/server";
import { analyzeProduct } from "@/lib/sentiment";

/**
 * Keeps the AI review summary up to date. When a review is added or deleted, the perfume's
 * analysis is re-run after the response has been sent, so the shopper or admin never waits for
 * the AI. If the AI service is down or fails, the stored summary simply stays as it was and the
 * Insights page marks it "Outdated" until the next successful run (or an admin presses Analyse).
 *
 * Set SENTIMENT_AUTO_REFRESH="off" to disable it (the tests do, so they never call the AI).
 */

type Run = { again: boolean };
const store = globalThis as unknown as { __sentimentRuns?: Map<string, Run> };
const running = (store.__sentimentRuns ??= new Map<string, Run>());

/** Run the analysis; a second request during a run asks for one more pass instead of a parallel run. */
export async function refreshSentiment(productId: string): Promise<void> {
  const existing = running.get(productId);
  if (existing) {
    existing.again = true; // reviews changed again while analysing: go once more at the end
    return;
  }
  const run: Run = { again: false };
  running.set(productId, run);
  try {
    do {
      run.again = false;
      const result = await analyzeProduct(productId);
      if (!result.ok) console.error(`[sentiment] automatic refresh failed (${result.status}): ${result.error}`);
    } while (run.again);
  } catch (err) {
    console.error("[sentiment] automatic refresh crashed:", (err as Error).message);
  } finally {
    running.delete(productId);
  }
}

/** Schedule a refresh after the current response. Never throws and never blocks the caller. */
export function refreshSentimentInBackground(productId: string): void {
  if (process.env.SENTIMENT_AUTO_REFRESH === "off") return;
  try {
    after(() => refreshSentiment(productId));
  } catch {
    // Not inside a request (a script): just start it.
    void refreshSentiment(productId);
  }
}
