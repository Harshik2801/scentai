import { CartView } from "@/components/cart-view";

export const metadata = { title: "Your cart" };

export default function CartPage() {
  return (
    <div className="mx-auto max-w-5xl px-4 py-8">
      <h1 className="mb-6 font-heading text-3xl font-semibold">Your cart</h1>
      <CartView />
    </div>
  );
}
