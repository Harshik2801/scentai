"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCart, useCartHydrated } from "@/lib/cart-store";
import { useCartPricing } from "@/lib/use-cart-pricing";
import { formatPrice } from "@/lib/format";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

const FIELDS = [
  { id: "name", label: "Full name", autoComplete: "name" },
  { id: "line1", label: "Street address", autoComplete: "address-line1" },
  { id: "city", label: "City", autoComplete: "address-level2" },
  { id: "postalCode", label: "Postal code", autoComplete: "postal-code" },
  { id: "country", label: "Country", autoComplete: "country-name" },
] as const;

type Shipping = Record<(typeof FIELDS)[number]["id"], string>;

export function CheckoutForm({ defaultName }: { defaultName: string }) {
  const router = useRouter();
  const hydrated = useCartHydrated();
  const items = useCart((s) => s.items);
  // Current server prices (and viewer offers); the remembered price is the fallback.
  const { prices, refresh } = useCartPricing(items.map((i) => i.productId));
  const unitOf = (i: { productId: string; priceCents: number }) => prices[i.productId]?.unitCents ?? i.priceCents;
  const subtotal = items.reduce((sum, i) => sum + unitOf(i) * i.quantity, 0);
  const clearCart = useCart((s) => s.clearCart);

  const [shipping, setShipping] = useState<Shipping>({
    name: defaultName,
    line1: "",
    city: "",
    postalCode: "",
    country: "",
  });
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  if (!hydrated) return <Skeleton className="h-64 w-full" />;

  if (items.length === 0) {
    return (
      <div className="rounded-lg border p-10 text-center">
        <p className="font-medium">Your cart is empty</p>
        <Link href="/category/all" className={cn(buttonVariants(), "mt-4")}>
          Continue shopping
        </Link>
      </div>
    );
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        // Only ids and quantities: the server decides the prices.
        body: JSON.stringify({
          items: items.map((i) => ({ productId: i.productId, quantity: i.quantity })),
          // The total shown on screen: the server refuses to charge anything different.
          expectedTotalCents: subtotal,
          shipping,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        order?: { id: string };
        priceChanged?: boolean;
      };
      if (!res.ok || !data.order) {
        // A price or offer changed since the page loaded: show the new total, charge nothing.
        if (data.priceChanged) await refresh();
        setError(data.error ?? "Could not place the order.");
        setLoading(false);
        return;
      }
      clearCart();
      router.push(`/orders/${data.order.id}?placed=1`);
      router.refresh();
    } catch {
      setError("Something went wrong. Please try again.");
      setLoading(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="grid gap-8 lg:grid-cols-[1fr_18rem]">
      <fieldset className="space-y-4" disabled={loading}>
        <legend className="mb-2 font-heading text-lg font-semibold">Shipping address</legend>
        {error && (
          <p
            role="alert"
            className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
          >
            {error}
          </p>
        )}
        {FIELDS.map((f) => (
          <div key={f.id} className="space-y-1.5">
            <Label htmlFor={f.id}>{f.label}</Label>
            <Input
              id={f.id}
              autoComplete={f.autoComplete}
              required
              value={shipping[f.id]}
              onChange={(e) => setShipping((s) => ({ ...s, [f.id]: e.target.value }))}
            />
          </div>
        ))}
      </fieldset>

      <aside className="h-fit space-y-3 rounded-lg border p-4">
        <h2 className="font-heading text-lg font-semibold">Order summary</h2>
        <ul className="space-y-1.5 text-sm">
          {items.map((i) => (
            <li key={i.productId} className="flex justify-between gap-2">
              <span>
                {i.name} x {i.quantity}
              </span>
              <span>
                {formatPrice(unitOf(i) * i.quantity)}
                {prices[i.productId]?.offerPercent ? (
                  <span className="ml-1 text-xs text-emerald-600" data-testid="checkout-offer">
                    ({prices[i.productId].offerPercent}% offer)
                  </span>
                ) : null}
              </span>
            </li>
          ))}
        </ul>
        <div className="flex justify-between border-t pt-3 font-medium">
          <span>Total</span>
          <span>{formatPrice(subtotal)}</span>
        </div>
        <Button type="submit" className="w-full" disabled={loading}>
          {loading ? "Placing order..." : "Place order"}
        </Button>
      </aside>
    </form>
  );
}
