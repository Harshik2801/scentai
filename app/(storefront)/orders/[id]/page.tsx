import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { CheckCircle2Icon } from "lucide-react";
import { auth } from "@/auth";
import { getOrderForUser } from "@/lib/orders";
import { formatDate, formatPrice } from "@/lib/format";
import { Badge } from "@/components/ui/badge";

export const metadata = { title: "Order details" };

export default async function OrderPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const { id } = await params;
  const session = await auth();
  if (!session?.user?.id) redirect(`/login?callbackUrl=/orders/${encodeURIComponent(id)}`);

  // Scoped to the signed-in user: someone else's order id gives a 404, not their data.
  const order = await getOrderForUser(session.user.id, id);
  if (!order) notFound();

  const justPlaced = (await searchParams).placed === "1";

  return (
    <div className="mx-auto max-w-3xl px-4 py-8">
      {justPlaced && (
        <div className="mb-6 flex items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-4 text-sm">
          <CheckCircle2Icon className="size-5 text-emerald-600" />
          Thank you! Your order has been placed.
        </div>
      )}
      <div className="flex items-center justify-between gap-2">
        <h1 className="font-heading text-2xl font-semibold">
          Order {order.id.slice(-8).toUpperCase()}
        </h1>
        <Badge variant="secondary">{order.status}</Badge>
      </div>
      <p className="mt-1 text-sm text-muted-foreground">
        Placed on {formatDate(order.createdAt)}
      </p>

      <ul className="mt-6 divide-y rounded-lg border">
        {order.items.map((i) => (
          <li key={i.id} className="flex justify-between gap-2 p-4 text-sm">
            <Link href={`/products/${i.product.slug}`} className="hover:underline">
              {i.product.name} x {i.quantity}
            </Link>
            <span>{formatPrice(i.priceCents * i.quantity)}</span>
          </li>
        ))}
        <li className="flex justify-between p-4 font-medium">
          <span>Total</span>
          <span data-testid="order-total">{formatPrice(order.totalCents)}</span>
        </li>
      </ul>

      <div className="mt-6 rounded-lg border p-4 text-sm">
        <p className="font-medium">Ships to</p>
        <p className="mt-1 text-muted-foreground">
          {order.shipName}
          <br />
          {order.shipLine1}
          <br />
          {order.shipPostalCode} {order.shipCity}, {order.shipCountry}
        </p>
      </div>

      <p className="mt-6 text-sm text-muted-foreground">
        Bought something you like? Open the product page to leave a review.{" "}
        <Link href="/orders" className="font-medium text-foreground hover:underline">
          All orders
        </Link>
      </p>
    </div>
  );
}
