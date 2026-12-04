import Link from "next/link";
import { PlusIcon } from "lucide-react";
import { listProductsForAdmin } from "@/lib/admin/products";
import { LOW_STOCK_THRESHOLD } from "@/lib/admin/stats";
import { formatPrice } from "@/lib/format";
import { StockEditor } from "@/components/admin/stock-editor";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

export const metadata = { title: "Products" };

export default async function AdminProductsPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const raw = (await searchParams).q;
  const q = (Array.isArray(raw) ? raw[0] : raw)?.trim().slice(0, 100) || undefined;
  const products = await listProductsForAdmin(q);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-heading text-2xl font-semibold">Products</h1>
        <Link href="/admin/products/new" className={cn(buttonVariants())}>
          <PlusIcon />
          New perfume
        </Link>
      </div>

      <form className="flex max-w-sm gap-2" role="search">
        <Input name="q" defaultValue={q} placeholder="Search name, brand or slug" aria-label="Search products" />
        <button type="submit" className={cn(buttonVariants({ variant: "outline" }))}>
          Search
        </button>
      </form>

      <p className="text-sm text-muted-foreground">{products.length} perfume(s)</p>

      <div className="overflow-x-auto rounded-xl border">
        <table className="w-full text-sm">
          <thead className="bg-muted/50 text-left text-muted-foreground">
            <tr>
              <th className="px-3 py-2 font-medium">Perfume</th>
              <th className="px-3 py-2 font-medium">Category</th>
              <th className="px-3 py-2 font-medium">Price</th>
              <th className="px-3 py-2 font-medium">Rating</th>
              <th className="px-3 py-2 font-medium">Stock</th>
              <th className="px-3 py-2 font-medium">
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {products.map((p) => (
              <tr key={p.id} data-testid="admin-product-row">
                <td className="px-3 py-2">
                  <p className="font-medium">{p.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {p.brand} · {p.slug}
                  </p>
                </td>
                <td className="px-3 py-2">{p.category.name}</td>
                <td className="px-3 py-2">{formatPrice(p.priceCents)}</td>
                <td className="px-3 py-2">
                  {p.rating.toFixed(1)}{" "}
                  <span className="text-xs text-muted-foreground">({p._count.reviews})</span>
                </td>
                <td className="px-3 py-2">
                  <div className="flex items-center gap-2">
                    <StockEditor id={p.id} name={p.name} stock={p.stock} />
                    {p.stock <= LOW_STOCK_THRESHOLD && (
                      <Badge variant={p.stock === 0 ? "destructive" : "outline"}>
                        {p.stock === 0 ? "Sold out" : "Low"}
                      </Badge>
                    )}
                  </div>
                </td>
                <td className="px-3 py-2 text-right">
                  <Link
                    href={`/admin/products/${p.id}`}
                    className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
                    aria-label={`Edit ${p.name}`}
                  >
                    Edit
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
