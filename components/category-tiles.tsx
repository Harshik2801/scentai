import Link from "next/link";
import { ArrowUpRightIcon } from "lucide-react";
import { PerfumeBottle } from "@/components/perfume-bottle";
import { categoryThemes, getTheme } from "@/lib/data/category-themes";
import type { CategoryView } from "@/lib/products";

/**
 * The home page's main navigation: one big colour tile per fragrance family
 * plus a "Browse all perfumes" tile. Opening a tile switches the whole site to
 * that tile's colour (see app/globals.css).
 */
export function CategoryTiles({
  categories,
  counts,
  total,
}: {
  categories: CategoryView[];
  counts: Record<string, number>;
  total: number;
}) {
  const tiles = [
    ...categories.map((c) => ({
      slug: c.slug,
      name: c.name,
      tagline: getTheme(c.slug, c.name).tagline,
      count: counts[c.slug] ?? 0,
    })),
    {
      slug: "all",
      name: categoryThemes.all.name,
      tagline: categoryThemes.all.tagline,
      count: total,
    },
  ];

  return (
    <section className="my-10">
      <h2 className="text-gradient mb-1 inline-block font-heading text-3xl font-semibold">
        Choose your fragrance family
      </h2>
      <p className="mb-5 text-sm text-muted-foreground">
        Pick a colour. The whole boutique changes to match your mood.
      </p>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {tiles.map((t, i) => {
          const theme = getTheme(t.slug, t.name);
          const isAll = t.slug === "all";
          return (
            <Link
              key={t.slug}
              href={`/category/${t.slug}`}
              style={{
                animationDelay: `${i * 90}ms`,
                background: isAll
                  ? "linear-gradient(135deg, #f59e0b 0%, #db2777 45%, #7c3aed 100%)"
                  : `linear-gradient(145deg, ${theme.from} 0%, ${theme.to} 100%)`,
              }}
              className="animate-rise group relative flex aspect-[5/4] flex-col justify-end overflow-hidden rounded-3xl p-6 text-white shadow-lg shadow-black/30 ring-1 ring-white/20 transition-all duration-500 hover:-translate-y-2 hover:shadow-2xl"
            >
              {/* light sweep + glow */}
              <span className="absolute -right-10 -top-10 size-56 rounded-full bg-white/25 blur-3xl transition-transform duration-700 group-hover:scale-150" />
              <span className="absolute inset-0 bg-gradient-to-t from-black/45 via-transparent to-transparent" />

              <ArrowUpRightIcon className="absolute right-5 top-5 size-6 opacity-70 transition-all duration-300 group-hover:-translate-y-1 group-hover:translate-x-1 group-hover:opacity-100" />

              {/* bottles */}
              {isAll ? (
                <div className="absolute bottom-4 right-3 flex items-end">
                  {["floral", "woody", "fresh"].map((s, k) => {
                    const th = getTheme(s);
                    return (
                      <PerfumeBottle
                        key={s}
                        name={th.name}
                        brand="ScentAI"
                        from={th.from}
                        to={th.to}
                        className={`-ml-6 w-16 drop-shadow-xl transition-transform duration-500 group-hover:-translate-y-3 sm:w-20 ${
                          k === 1 ? "z-10 w-20 sm:w-24" : ""
                        }`}
                      />
                    );
                  })}
                </div>
              ) : (
                <PerfumeBottle
                  name={t.name}
                  brand="ScentAI"
                  from={theme.from}
                  to={theme.to}
                  className="absolute bottom-4 right-5 w-24 rotate-12 drop-shadow-2xl transition-all duration-500 group-hover:-translate-y-3 group-hover:rotate-0 group-hover:scale-110 sm:w-28"
                />
              )}

              <div className="relative max-w-[60%]">
                <h3 className="font-heading text-2xl font-semibold leading-tight [text-shadow:0_2px_12px_rgba(0,0,0,0.4)]">
                  {t.name}
                </h3>
                <p className="mt-1 text-xs text-white/85 [text-shadow:0_1px_8px_rgba(0,0,0,0.4)]">
                  {t.tagline}
                </p>
                <p className="mt-2 text-xs font-medium uppercase tracking-widest text-white/90">
                  {t.count} fragrances
                </p>
              </div>
            </Link>
          );
        })}
      </div>
    </section>
  );
}
