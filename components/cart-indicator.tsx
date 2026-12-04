"use client";

import { useEffect } from "react";
import Link from "next/link";
import { ShoppingBagIcon } from "lucide-react";
import { useCart } from "@/lib/cart-store";

export function CartIndicator() {
  const count = useCart((s) => s.items.reduce((n, i) => n + i.quantity, 0));

  // Load the saved cart from localStorage after the first render (see cart-store.ts).
  useEffect(() => {
    useCart.persist.rehydrate();
  }, []);

  return (
    <Link
      href="/cart"
      className="relative inline-flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
      aria-label={`Cart, ${count} items`}
    >
      <ShoppingBagIcon className="size-4" />
      {count > 0 && (
        <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-medium text-primary-foreground">
          {count}
        </span>
      )}
    </Link>
  );
}
