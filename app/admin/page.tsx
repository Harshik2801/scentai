import Link from "next/link";
import { getDashboardStats, LOW_STOCK_THRESHOLD } from "@/lib/admin/stats";
import { ORDER_STATUSES } from "@/lib/admin/orders";
import { formatDate, formatPrice } from "@/lib/format";
import { Badge } from "@/components/ui/badge";

export const metadata = { title: "Dashboard" };

function Stat({ label, value, href }: { label: string; value: string | number; href?: string }) {
  const body = (
    <div className="rounded-xl border p-4 transition-colors hover:bg-muted/40">
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className="mt-1 font-heading text-2xl font-semibold">{value}</p>
    </div>
  );
  return href ? <Link href={href}>{body}</Link> : body;
}

export default async function AdminHome() {
  const s = await getDashboardStats();

  return (
    <div className="space-y-6">
      <h1 className="font-heading text-2xl font-semibold">Admin Dashboard</h1>

      <section aria-label="Totals" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Revenue (paid orders)" value={formatPrice(s.revenueCents)} />
        <Stat label="Orders" value={s.orderCount} href="/admin/orders" />
        <Stat label="Perfumes" value={s.products} href="/admin/products" />
        <Stat label="Customers" value={s.customers} />
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-xl border p-4">
          <h2 className="font-medium">Orders by status</h2>
          <ul className="mt-3 space-y-1.5 text-sm">
            {ORDER_STATUSES.map((status) => (
              <li key={status} className="flex justify-between">
                <Link href={`/admin/orders?status=${status}`} className="hover:underline">
                  {status}
                </Link>
                <span data-testid={`status-count-${status}`}>{s.ordersByStatus[status] ?? 0}</span>
              </li>
            ))}
          </ul>
        </section>

        <section className="rounded-xl border p-4">
          <h2 className="font-medium">Low stock ({LOW_STOCK_THRESHOLD} or fewer)</h2>
          {s.lowStock.length === 0 ? (
            <p className="mt-3 text-sm text-muted-foreground">Every perfume is well stocked.</p>
          ) : (
            <ul className="mt-3 space-y-1.5 text-sm">
              {s.lowStock.map((p) => (
                <li key={p.id} className="flex justify-between gap-2">
                  <Link href={`/admin/products/${p.id}`} className="hover:underline">
                    {p.name}
                  </Link>
                  <Badge variant={p.stock === 0 ? "destructive" : "outline"}>
                    {p.stock === 0 ? "Sold out" : `${p.stock} left`}
                  </Badge>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <section className="rounded-xl border p-4">
        <div className="flex items-center justify-between">
          <h2 className="font-medium">Latest orders</h2>
          <Link href="/admin/orders" className="text-sm text-muted-foreground hover:underline">
            All orders
          </Link>
        </div>
        {s.latest.length === 0 ? (
          <p className="mt-3 text-sm text-muted-foreground">No orders yet.</p>
        ) : (
          <ul className="mt-3 divide-y text-sm">
            {s.latest.map((o) => (
              <li key={o.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <Link href={`/admin/orders/${o.id}`} className="font-medium hover:underline">
                  {o.id.slice(-8).toUpperCase()}
                </Link>
                <span className="text-muted-foreground">{o.user.email}</span>
                <span className="text-muted-foreground">{formatDate(o.createdAt)}</span>
                <Badge variant="secondary">{o.status}</Badge>
                <span>{formatPrice(o.totalCents)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <p className="text-sm text-muted-foreground">
        {s.reviews} perfume reviews and {s.storeReviews} store reviews.{" "}
        <Link href="/admin/reviews" className="hover:underline">
          Moderate reviews
        </Link>
      </p>
    </div>
  );
}
