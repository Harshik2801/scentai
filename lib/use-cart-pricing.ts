"use client";

import { useCallback, useEffect, useState } from "react";

/** Today's price of a cart item, from GET /api/cart-pricing. */
export type LivePrice = {
  priceCents: number;
  /** 0 when the shopper has no viewer offer for this perfume. */
  offerPercent: number;
  /** Price per unit after the offer: what checkout will charge. */
  unitCents: number;
  offerExpiresAt: string | null;
  stock: number;
};

/**
 * The cart in the browser remembers the price from when an item was added, but the price may
 * have changed since (an admin applied a new price, or the shopper has a viewer offer). This
 * hook asks the server for current prices so the cart and checkout show what will be charged.
 * Until the answer arrives, or if it fails, callers fall back to the remembered price.
 */
export function useCartPricing(productIds: string[]) {
  const [prices, setPrices] = useState<Record<string, LivePrice>>({});
  const [loaded, setLoaded] = useState(false);
  const key = [...productIds].sort().join(",");

  const load = useCallback(async (): Promise<Record<string, LivePrice> | null> => {
    if (!key) return null;
    try {
      const res = await fetch(`/api/cart-pricing?ids=${encodeURIComponent(key)}`, { cache: "no-store" });
      if (!res.ok) return null;
      return ((await res.json()) as { items: Record<string, LivePrice> }).items;
    } catch {
      return null; // offline or server error: keep showing the remembered prices
    }
  }, [key]);

  useEffect(() => {
    let cancelled = false;
    void load().then((items) => {
      if (cancelled) return;
      if (items) setPrices(items);
      setLoaded(true);
    });
    return () => {
      cancelled = true;
    };
  }, [load]);

  /** Ask again (for example after the server said the total changed). */
  const refresh = useCallback(async () => {
    const items = await load();
    if (items) setPrices(items);
  }, [load]);

  return { prices, loaded, refresh };
}
