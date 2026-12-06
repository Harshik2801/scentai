"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useCart } from "@/lib/cart-store";
import { formatPrice } from "@/lib/format";
import type { ChatAction } from "@/lib/chatbot";

/**
 * Buttons under a chatbot answer. The assistant only PROPOSES these. Nothing happens until the
 * customer presses a button, and each button calls the same signed-in endpoints as the rest of
 * the shop (POST /api/orders, POST /api/orders/[id]/cancel), which check who is asking.
 */
type Props = { action: ChatAction };

export function ChatActionView({ action }: Props) {
  if (action.type === "add_to_cart") return <AddToCart action={action} />;
  if (action.type === "order") return <PlaceOrder action={action} />;
  return <CancelOrder action={action} />;
}

const box = "mt-2 rounded-md border bg-background p-2.5 text-foreground";

function AddToCart({ action }: { action: Extract<ChatAction, { type: "add_to_cart" }> }) {
  const addItem = useCart((s) => s.addItem);
  const [added, setAdded] = useState(false);
  const { product, quantity } = action;
  return (
    <div className={box} data-testid="chat-action-cart">
      {added ? (
        <p className="text-xs">
          Added {quantity} x {product.name} to your cart.{" "}
          <Link href="/cart" className="font-medium underline underline-offset-2">
            View cart
          </Link>
        </p>
      ) : (
        <Button
          type="button"
          size="sm"
          className="w-full"
          onClick={() => {
            addItem(
              {
                productId: product.id,
                slug: product.slug,
                name: product.name,
                priceCents: product.priceCents,
                image: product.image,
                maxQuantity: product.maxQuantity,
              },
              quantity,
            );
            setAdded(true);
          }}
        >
          Add {quantity} x {product.name} to cart ({formatPrice(product.priceCents * quantity)})
        </Button>
      )}
    </div>
  );
}

type OrderAction = Extract<ChatAction, { type: "order" }>;

function PlaceOrder({ action }: { action: OrderAction }) {
  const pathname = usePathname();
  const { product } = action;
  const [quantity, setQuantity] = useState(action.quantity);
  const [shipping, setShipping] = useState(action.shipping);
  // Unit price the customer agreed to. Changes only when the server reports a new price.
  const [unitCents, setUnitCents] = useState(product.priceCents);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [placed, setPlaced] = useState<{ id: string; totalCents: number } | null>(null);

  if (!action.signedIn) {
    return (
      <div className={box} data-testid="chat-action-order">
        <p className="text-xs">
          To order {product.name} you need to sign in.{" "}
          <Link
            href={`/login?callbackUrl=${encodeURIComponent(pathname || "/")}`}
            className="font-medium underline underline-offset-2"
          >
            Sign in
          </Link>
        </p>
      </div>
    );
  }
  if (placed) {
    return (
      <div className={box} data-testid="chat-action-order" role="status">
        <p className="text-xs">
          Order placed: {quantity} x {product.name}, total {formatPrice(placed.totalCents)}.{" "}
          <Link href={`/orders/${placed.id}`} className="font-medium underline underline-offset-2">
            View order
          </Link>
        </p>
      </div>
    );
  }

  const total = unitCents * quantity;
  const set = (key: keyof typeof shipping) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setShipping((s) => ({ ...s, [key]: e.target.value }));

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items: [{ productId: product.id, quantity }],
          shipping,
          expectedTotalCents: total,
        }),
      });
      const data = await res.json().catch(() => null);
      if (res.status === 201 && data?.order) {
        setPlaced({ id: data.order.id, totalCents: data.order.totalCents });
      } else if (data?.priceChanged && typeof data.totalCents === "number") {
        setUnitCents(Math.round(data.totalCents / quantity));
        setError(`The price changed. The new total is ${formatPrice(data.totalCents)}. Press the button again to confirm.`);
      } else if (res.status === 401) {
        setError("Your session ended. Please sign in again.");
      } else {
        setError(data?.error ?? "Could not place the order. Please try again.");
      }
    } catch {
      setError("I could not reach the server. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  const field = (label: string, key: keyof typeof shipping, autoComplete: string) => (
    <label className="block text-xs">
      <span className="text-muted-foreground">{label}</span>
      <Input
        value={shipping[key]}
        onChange={set(key)}
        autoComplete={autoComplete}
        required
        maxLength={key === "line1" ? 120 : 80}
        className="mt-0.5 h-7 text-xs md:text-xs"
      />
    </label>
  );

  return (
    <form onSubmit={submit} className={box} data-testid="chat-action-order">
      <p className="text-xs font-medium">Order {product.name}</p>
      <div className="mt-1.5 flex items-center gap-2 text-xs">
        <label className="flex items-center gap-1.5">
          <span className="text-muted-foreground">Quantity</span>
          <Input
            type="number"
            min={1}
            max={product.maxQuantity}
            value={quantity}
            onChange={(e) =>
              setQuantity(Math.max(1, Math.min(product.maxQuantity, Number(e.target.value) || 1)))
            }
            aria-label="Quantity"
            className="h-7 w-14 text-xs md:text-xs"
          />
        </label>
        <span className="text-muted-foreground">
          {formatPrice(unitCents)} each, free shipping
        </span>
      </div>
      <div className="mt-2 space-y-1.5">
        {field("Name", "name", "name")}
        {field("Street address", "line1", "address-line1")}
        <div className="grid grid-cols-2 gap-1.5">
          {field("City", "city", "address-level2")}
          {field("Postal code", "postalCode", "postal-code")}
        </div>
        {field("Country", "country", "country-name")}
      </div>
      {error && (
        <p role="alert" className="mt-2 text-xs text-destructive">
          {error}
        </p>
      )}
      <Button type="submit" size="sm" className="mt-2 w-full" disabled={busy}>
        {busy ? "Placing order..." : `Place order (${formatPrice(total)})`}
      </Button>
      <p className="mt-1 text-[11px] text-muted-foreground">
        Nothing is ordered until you press the button. This is a demo shop: no payment is taken.
      </p>
    </form>
  );
}

function CancelOrder({ action }: { action: Extract<ChatAction, { type: "cancel_order" }> }) {
  const { order } = action;
  const [step, setStep] = useState<"idle" | "confirm" | "done" | "kept">("idle");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function cancel() {
    setBusy(true);
    setError("");
    try {
      const res = await fetch(`/api/orders/${encodeURIComponent(order.id)}/cancel`, { method: "POST" });
      const data = await res.json().catch(() => null);
      if (res.ok) setStep("done");
      else setError(data?.error ?? "Could not cancel the order. Please try again.");
    } catch {
      setError("I could not reach the server. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={box} data-testid="chat-action-cancel">
      {step === "done" ? (
        <p className="text-xs" role="status">
          Order {order.number} is cancelled and the items are back in stock.
        </p>
      ) : step === "kept" ? (
        <p className="text-xs">OK, order {order.number} is unchanged.</p>
      ) : step === "confirm" ? (
        <div>
          <p className="text-xs">
            Cancel order {order.number} ({order.summary}, {formatPrice(order.totalCents)})? This cannot be
            undone.
          </p>
          {error && (
            <p role="alert" className="mt-1 text-xs text-destructive">
              {error}
            </p>
          )}
          <div className="mt-2 flex gap-2">
            <Button type="button" size="sm" variant="destructive" disabled={busy} onClick={cancel}>
              {busy ? "Cancelling..." : "Yes, cancel order"}
            </Button>
            <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => setStep("kept")}>
              Keep it
            </Button>
          </div>
        </div>
      ) : (
        <Button type="button" size="sm" variant="outline" className="w-full" onClick={() => setStep("confirm")}>
          Cancel order {order.number} ({formatPrice(order.totalCents)})
        </Button>
      )}
    </div>
  );
}
