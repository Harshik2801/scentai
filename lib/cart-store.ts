"use client";

import { useSyncExternalStore } from "react";
import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";

/**
 * Client-side cart state, persisted to localStorage so the cart survives reloads.
 * The cart page (/cart) edits it and checkout (/checkout) sends only product ids and
 * quantities to POST /api/orders; the server re-reads prices and stock.
 * maxQuantity (stock at the time of adding, capped at MAX_PER_ITEM) only improves
 * the UI; the server is the real stock check.
 */
export type CartItem = {
  productId: string;
  slug: string;
  name: string;
  priceCents: number;
  image: string;
  quantity: number;
  maxQuantity?: number;
};

/** Matches the per-line limit in checkoutSchema (lib/validation.ts). */
export const MAX_PER_ITEM = 20;

const clamp = (qty: number, max = MAX_PER_ITEM) =>
  Math.max(0, Math.min(qty, max, MAX_PER_ITEM));

type CartState = {
  items: CartItem[];
  addItem: (item: Omit<CartItem, "quantity">, qty?: number) => void;
  removeItem: (productId: string) => void;
  updateQuantity: (productId: string, qty: number) => void;
  clearCart: () => void;
};

export const useCart = create<CartState>()(
  persist(
    (set) => ({
      items: [],
      addItem: (item, qty = 1) =>
        set((state) => {
          const existing = state.items.find((i) => i.productId === item.productId);
          if (existing) {
            return {
              items: state.items.map((i) =>
                i.productId === item.productId
                  ? {
                      ...i,
                      maxQuantity: item.maxQuantity ?? i.maxQuantity,
                      quantity: clamp(i.quantity + qty, item.maxQuantity ?? i.maxQuantity),
                    }
                  : i,
              ),
            };
          }
          const quantity = clamp(qty, item.maxQuantity);
          if (quantity === 0) return state;
          return { items: [...state.items, { ...item, quantity }] };
        }),
      removeItem: (productId) =>
        set((state) => ({
          items: state.items.filter((i) => i.productId !== productId),
        })),
      updateQuantity: (productId, qty) =>
        set((state) => ({
          items:
            qty <= 0
              ? state.items.filter((i) => i.productId !== productId)
              : state.items.map((i) =>
                  i.productId === productId
                    ? { ...i, quantity: Math.max(1, clamp(qty, i.maxQuantity)) }
                    : i,
                ),
        })),
      clearCart: () => set({ items: [] }),
    }),
    {
      name: "scentai-cart",
      storage: createJSONStorage(() => localStorage),
      // Do not read localStorage during the first render: the server HTML has an
      // empty cart, so the client must start empty too. CartIndicator calls
      // useCart.persist.rehydrate() after mount (no hydration mismatch).
      skipHydration: true,
    },
  ),
);

/** Total number of units in the cart (selector helper). */
export const selectCartCount = (s: CartState) =>
  s.items.reduce((n, i) => n + i.quantity, 0);

/** Cart subtotal in cents (selector helper). */
export const selectCartSubtotal = (s: CartState) =>
  s.items.reduce((sum, i) => sum + i.priceCents * i.quantity, 0);

/**
 * True once the saved cart has been read from localStorage. Pages that show the cart
 * use this to avoid flashing "Your cart is empty" before the real items load.
 */
export function useCartHydrated() {
  return useSyncExternalStore(
    (onChange) => useCart.persist.onFinishHydration(onChange),
    () => useCart.persist.hasHydrated(),
    () => false,
  );
}
