"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/**
 * Tells the server that this product page was opened (one request per page load). It runs in
 * the browser after the page is shown, so crawlers and link prefetching are not counted.
 * When the view unlocks a viewer offer for a signed-in shopper, the page is refreshed once so
 * the offer appears straight away.
 */
export function ProductViewTracker({ slug }: { slug: string }) {
  const router = useRouter();
  useEffect(() => {
    let cancelled = false;
    fetch(`/api/products/${encodeURIComponent(slug)}/view`, { method: "POST", keepalive: true })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { newOffer?: boolean } | null) => {
        if (!cancelled && data?.newOffer) router.refresh();
      })
      .catch(() => {
        // Tracking is best effort: it must never break the page.
      });
    return () => {
      cancelled = true;
    };
  }, [slug, router]);
  return null;
}
