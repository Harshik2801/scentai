import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { PerfumeBottle } from "@/components/perfume-bottle";
import { StarRating } from "@/components/star-rating";
import { getTheme } from "@/lib/data/category-themes";
import { formatPrice } from "@/lib/format";
import type { ProductView } from "@/lib/products";

/**
 * Product card. The perfume is drawn as a bottle in its fragrance family's
 * colours, so a category page looks like one colour world.
 */
export function ProductCard({ product }: { product: ProductView }) {
  const outOfStock = product.stock <= 0;
  const theme = getTheme(product.category.slug);

  return (
    <Link href={`/products/${product.slug}`} className="group block focus:outline-none">
      <div className="overflow-hidden rounded-2xl bg-card ring-1 ring-foreground/10 transition-all duration-300 group-hover:-translate-y-1.5 group-hover:shadow-2xl group-hover:ring-primary/50 group-focus-visible:ring-2 group-focus-visible:ring-ring">
        <div
          className="relative flex aspect-[4/5] items-center justify-center overflow-hidden"
          style={{
            background: `linear-gradient(160deg, ${theme.from}55 0%, ${theme.to}cc 100%)`,
          }}
        >
          <span
            className="absolute size-40 rounded-full opacity-50 blur-3xl transition-transform duration-700 group-hover:scale-125"
            style={{ backgroundColor: theme.glow }}
          />
          <PerfumeBottle
            name={product.name}
            brand={product.brand}
            from={theme.from}
            to={theme.to}
            className="relative w-[46%] drop-shadow-[0_18px_30px_rgba(0,0,0,0.45)] transition-transform duration-500 group-hover:-translate-y-2 group-hover:rotate-3 group-hover:scale-110"
          />

          <div className="absolute left-3 top-3 flex gap-1.5">
            <Badge variant="secondary">{product.category.name}</Badge>
            {outOfStock && <Badge variant="destructive">Sold out</Badge>}
          </div>

          {/* hover peek: slides up with the top notes */}
          <div className="absolute inset-x-0 bottom-0 translate-y-full bg-black/70 p-3 text-white backdrop-blur transition-transform duration-300 group-hover:translate-y-0 group-focus-visible:translate-y-0">
            <p className="text-[10px] uppercase tracking-widest text-white/60">Notes</p>
            <p className="text-xs">{product.notes.slice(0, 3).join(" · ")}</p>
          </div>
        </div>

        <div className="space-y-1 p-3">
          <h3 className="font-heading text-sm font-medium leading-snug">{product.name}</h3>
          <p className="text-xs text-muted-foreground">{product.brand}</p>
          <div className="flex items-center justify-between pt-1">
            <StarRating rating={product.rating} size={12} />
            <span className="font-heading text-sm font-semibold text-primary">
              {formatPrice(product.priceCents)}
            </span>
          </div>
        </div>
      </div>
    </Link>
  );
}
