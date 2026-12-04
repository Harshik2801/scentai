import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { CheckoutForm } from "@/components/checkout-form";

export const metadata = { title: "Checkout" };

export default async function CheckoutPage() {
  const session = await auth();
  // Guests sign in first and come straight back here (the cart stays in localStorage).
  if (!session?.user) redirect("/login?callbackUrl=/checkout");

  return (
    <div className="mx-auto max-w-5xl px-4 py-8">
      <h1 className="font-heading text-3xl font-semibold">Checkout</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        This is a demo store: no payment is taken. Placing the order marks it as paid.
      </p>
      <div className="mt-6">
        <CheckoutForm defaultName={session.user.name ?? ""} />
      </div>
    </div>
  );
}
