"use client";

import Image from "next/image";
import Link from "next/link";
import { MinusIcon, PlusIcon, ShoppingBagIcon, Trash2Icon } from "lucide-react";
import { MAX_PER_ITEM, useCart, useCartHydrated } from "@/lib/cart-store";
import { useCartPricing } from "@/lib/use-cart-pricing";
import { formatPrice } from "@/lib/format";
import { Button, buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

export function CartView() {
  const hydrated = useCartHydrated();
  const items = useCart((s) => s.items);
  // Current server prices (and viewer offers); the remembered price is the fallback.
  const { prices } = useCartPricing(items.map((i) => i.productId));
  const unitOf = (i: { productId: string; priceCents: number }) => prices[i.productId]?.unitCents ?? i.priceCents;
  const subtotal = items.reduce((sum, i) => sum + unitOf(i) * i.quantity, 0);
  const updateQuantity = useCart((s) => s.updateQuantity);
  const removeItem = useCart((s) => s.removeItem);

  if (!hydrated) {
    return (
      <div className="space-y-3" aria-busy="true">
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-24 w-full" />
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className="rounded-lg border p-10 text-center">
        <ShoppingBagIcon className="mx-auto size-8 text-muted-foreground" />
        <p className="mt-3 font-medium">Your cart is empty</p>
        <Link href="/category/all" className={cn(buttonVariants(), "mt-4")}>
          Continue shopping
        </Link>
      </div>
    );
  }

  return (
    <div className="grid gap-8 lg:grid-cols-[1fr_18rem]">
      <ul className="divide-y rounded-lg border">
        {items.map((item) => {
          const max = Math.min(item.maxQuantity ?? MAX_PER_ITEM, MAX_PER_ITEM);
          return (
            <li key={item.productId} className="flex gap-4 p-4" data-testid="cart-line">
              {item.image ? (
                <Image
                  src={item.image}
                  alt=""
                  width={80}
                  height={80}
                  className="size-20 shrink-0 rounded-md object-cover"
                />
              ) : (
                <div className="size-20 shrink-0 rounded-md bg-muted" />
              )}
              <div className="flex flex-1 flex-col gap-2">
                <div className="flex justify-between gap-2">
                  <Link href={`/products/${item.slug}`} className="font-medium hover:underline">
                    {item.name}
                  </Link>
                  <span className="font-medium">
                    {formatPrice(unitOf(item) * item.quantity)}
                  </span>
                </div>
                <p className="text-sm text-muted-foreground">
                  {formatPrice(unitOf(item))} each
                  {prices[item.productId]?.offerPercent ? (
                    <span data-testid="cart-offer">
                      {" "}
                      <span className="line-through">{formatPrice(prices[item.productId].priceCents)}</span>{" "}
                      <span className="font-medium text-emerald-600">
                        {prices[item.productId].offerPercent}% viewer offer
                      </span>
                    </span>
                  ) : null}
                </p>
                <div className="mt-auto flex items-center gap-2">
                  <Button
                    size="icon-sm"
                    variant="outline"
                    aria-label={`Decrease quantity of ${item.name}`}
                    disabled={item.quantity <= 1}
                    onClick={() => updateQuantity(item.productId, item.quantity - 1)}
                  >
                    <MinusIcon />
                  </Button>
                  <span className="w-6 text-center text-sm" aria-label="Quantity">
                    {item.quantity}
                  </span>
                  <Button
                    size="icon-sm"
                    variant="outline"
                    aria-label={`Increase quantity of ${item.name}`}
                    disabled={item.quantity >= max}
                    onClick={() => updateQuantity(item.productId, item.quantity + 1)}
                  >
                    <PlusIcon />
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="ml-auto"
                    onClick={() => removeItem(item.productId)}
                  >
                    <Trash2Icon />
                    Remove
                  </Button>
                </div>
              </div>
            </li>
          );
        })}
      </ul>

      <aside className="h-fit space-y-3 rounded-lg border p-4">
        <div className="flex justify-between text-sm">
          <span className="text-muted-foreground">Subtotal</span>
          <span data-testid="cart-subtotal">{formatPrice(subtotal)}</span>
        </div>
        <div className="flex justify-between text-sm">
          <span className="text-muted-foreground">Shipping</span>
          <span>Free</span>
        </div>
        <p className="text-xs text-muted-foreground">
          Prices are confirmed at checkout.
        </p>
        <Link href="/checkout" className={cn(buttonVariants(), "w-full")}>
          Checkout
        </Link>
      </aside>
    </div>
  );
}
