import { prisma } from "@/lib/prisma";
import { listFeaturedForAdmin } from "@/lib/admin/featured";
import { FeaturedManager } from "@/components/admin/featured-manager";
import { listOptions } from "@/lib/admin/options";

export const metadata = { title: "Featured perfumes" };

export default async function AdminFeaturedPage() {
  const [rows, tags] = await Promise.all([listFeaturedForAdmin(), listOptions("tag")]);
  const featuredIds = rows.map((r) => r.productId);
  const candidates = await prisma.product.findMany({
    where: { id: { notIn: featuredIds } },
    orderBy: { name: "asc" },
    select: { id: true, name: true },
  });

  return (
    <div className="space-y-4">
      <div>
        <h1 className="font-heading text-2xl font-semibold">Featured perfumes</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          The home page carousel shows these perfumes in this order. Colours tint the bottle and
          its glow.
        </p>
      </div>
      <FeaturedManager
        rows={rows.map((r) => ({
          id: r.id,
          tag: r.tag,
          colorFrom: r.colorFrom,
          colorTo: r.colorTo,
          glow: r.glow,
          product: r.product,
        }))}
        candidates={candidates}
        tags={tags}
      />
    </div>
  );
}
