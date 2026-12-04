import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { getOrdersForUser } from "@/lib/orders";
import { formatDate, formatPrice } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export const metadata = { title: "Your orders" };

export default async function OrdersPage() {
  const session = await auth();
  if (!session?.user?.id) redirect("/login?callbackUrl=/orders");

  const orders = await getOrdersForUser(session.user.id);

  return (
    <div className="mx-auto max-w-3xl px-4 py-8">
      <h1 className="mb-6 font-heading text-3xl font-semibold">Your orders</h1>
      {orders.length === 0 ? (
        <div className="rounded-lg border p-10 text-center">
          <p className="font-medium">You have not placed any orders yet.</p>
          <Link href="/category/all" className={cn(buttonVariants(), "mt-4")}>
            Start shopping
          </Link>
        </div>
      ) : (
        <ul className="space-y-3">
          {orders.map((o) => (
            <li key={o.id}>
              <Link
                href={`/orders/${o.id}`}
                className="block rounded-lg border p-4 transition-colors hover:bg-muted/50"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium">Order {o.id.slice(-8).toUpperCase()}</span>
                  <Badge variant="secondary">{o.status}</Badge>
                </div>
                <p className="mt-1 text-sm text-muted-foreground">
                  {formatDate(o.createdAt)} ·{" "}
                  {o.items.reduce((n, i) => n + i.quantity, 0)} item(s) ·{" "}
                  {formatPrice(o.totalCents)}
                </p>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
