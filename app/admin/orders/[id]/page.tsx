import Link from "next/link";
import { notFound } from "next/navigation";
import { getOrderForAdmin, NEXT_STATUSES } from "@/lib/admin/orders";
import { formatDate, formatPrice } from "@/lib/format";
import { OrderStatusControl } from "@/components/admin/order-status-control";
import { Badge } from "@/components/ui/badge";

export const metadata = { title: "Order" };

export default async function AdminOrderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const order = await getOrderForAdmin(id);
  if (!order) notFound();

  return (
    <div className="max-w-3xl space-y-5">
      <Link href="/admin/orders" className="text-sm text-muted-foreground hover:text-foreground">
        All orders
      </Link>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="font-heading text-2xl font-semibold">
          Order {order.id.slice(-8).toUpperCase()}
        </h1>
        <Badge
          data-testid="admin-order-status"
          variant={order.status === "CANCELLED" ? "destructive" : "secondary"}
        >
          {order.status}
        </Badge>
      </div>
      <p className="text-sm text-muted-foreground">
        Placed {formatDate(order.createdAt)} by {order.user.name ?? "a customer"} (
        {order.user.email})
      </p>

      <section className="space-y-2">
        <h2 className="font-medium">Change status</h2>
        <OrderStatusControl id={order.id} next={NEXT_STATUSES[order.status]} />
      </section>

      <ul className="divide-y rounded-xl border text-sm">
        {order.items.map((i) => (
          <li key={i.id} className="flex flex-wrap justify-between gap-2 p-3">
            <span>
              <Link href={`/products/${i.product.slug}`} className="hover:underline">
                {i.product.name}
              </Link>{" "}
              x {i.quantity}
              <span className="ml-2 text-xs text-muted-foreground">
                ({i.product.stock} in stock)
              </span>
            </span>
            <span>{formatPrice(i.priceCents * i.quantity)}</span>
          </li>
        ))}
        <li className="flex justify-between p-3 font-medium">
          <span>Total</span>
          <span>{formatPrice(order.totalCents)}</span>
        </li>
      </ul>

      <section className="rounded-xl border p-3 text-sm">
        <h2 className="font-medium">Ships to</h2>
        <p className="mt-1 text-muted-foreground">
          {order.shipName}
          <br />
          {order.shipLine1}
          <br />
          {order.shipPostalCode} {order.shipCity}, {order.shipCountry}
        </p>
      </section>
    </div>
  );
}
