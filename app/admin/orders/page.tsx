import Link from "next/link";
import type { OrderStatus } from "@prisma/client";
import { listOrdersForAdmin, ORDER_STATUSES } from "@/lib/admin/orders";
import { formatDate, formatPrice } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

export const metadata = { title: "Orders" };

export default async function AdminOrdersPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const raw = (await searchParams).status;
  const value = Array.isArray(raw) ? raw[0] : raw;
  // Unknown values are ignored instead of failing the query.
  const status = ORDER_STATUSES.includes(value as OrderStatus) ? (value as OrderStatus) : undefined;
  const orders = await listOrdersForAdmin(status);

  const filters: { label: string; href: string; active: boolean }[] = [
    { label: "All", href: "/admin/orders", active: !status },
    ...ORDER_STATUSES.map((s) => ({
      label: s,
      href: `/admin/orders?status=${s}`,
      active: status === s,
    })),
  ];

  return (
    <div className="space-y-4">
      <h1 className="font-heading text-2xl font-semibold">Orders</h1>

      <nav aria-label="Filter by status" className="flex flex-wrap gap-1.5">
        {filters.map((f) => (
          <Link
            key={f.label}
            href={f.href}
            aria-current={f.active ? "page" : undefined}
            className={cn(
              "rounded-full border px-3 py-1 text-xs",
              f.active ? "bg-foreground text-background" : "hover:bg-muted",
            )}
          >
            {f.label}
          </Link>
        ))}
      </nav>

      {orders.length === 0 ? (
        <p className="rounded-xl border p-6 text-sm text-muted-foreground">No orders here.</p>
      ) : (
        <div className="overflow-x-auto rounded-xl border">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-left text-muted-foreground">
              <tr>
                <th className="px-3 py-2 font-medium">Order</th>
                <th className="px-3 py-2 font-medium">Customer</th>
                <th className="px-3 py-2 font-medium">Date</th>
                <th className="px-3 py-2 font-medium">Lines</th>
                <th className="px-3 py-2 font-medium">Total</th>
                <th className="px-3 py-2 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {orders.map((o) => (
                <tr key={o.id} data-testid="admin-order-row">
                  <td className="px-3 py-2">
                    <Link href={`/admin/orders/${o.id}`} className="font-medium hover:underline">
                      {o.id.slice(-8).toUpperCase()}
                    </Link>
                  </td>
                  <td className="px-3 py-2">{o.user.name ?? o.user.email}</td>
                  <td className="px-3 py-2">{formatDate(o.createdAt)}</td>
                  <td className="px-3 py-2">{o._count.items}</td>
                  <td className="px-3 py-2">{formatPrice(o.totalCents)}</td>
                  <td className="px-3 py-2">
                    <Badge variant={o.status === "CANCELLED" ? "destructive" : "secondary"}>
                      {o.status}
                    </Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
