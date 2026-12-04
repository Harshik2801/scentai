import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeftIcon } from "lucide-react";
import { ProductFilters } from "@/components/product-filters";
import { ProductCard } from "@/components/product-card";
import { PerfumeBottle } from "@/components/perfume-bottle";
import { getTheme } from "@/lib/data/category-themes";
import { getCategories, getProducts } from "@/lib/products";
import { parseProductQueryOrDefault } from "@/lib/validation";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const category = (await getCategories()).find((c) => c.slug === slug);
  return { title: getTheme(slug, category?.name).name };
}

export default async function CategoryPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { slug } = await params;
  const sp = await searchParams;

  const categories = await getCategories();
  const isAll = slug === "all";
  if (!isAll && !categories.some((c) => c.slug === slug)) notFound();

  // Bad filter values (?min=abc) are ignored here; the API answers them with a 400.
  const filters = parseProductQueryOrDefault(sp);
  // A family page is fixed to its own family; "Browse all" honours the dropdown (?category=).
  const products = await getProducts({ ...filters, category: isAll ? filters.category : slug });
  const nameOf = (s: string) => categories.find((c) => c.slug === s)?.name;
  // Categories added in the admin panel use the neutral theme with their own name.
  const theme = getTheme(slug, nameOf(slug));

  const banner = isAll
    ? "linear-gradient(120deg, #f59e0b 0%, #db2777 50%, #7c3aed 100%)"
    : `linear-gradient(120deg, ${theme.from} 0%, ${theme.to} 100%)`;
  const bannerBottles = isAll ? ["floral", "woody", "oriental", "fresh"] : [slug, slug, slug];

  return (
    <div className="mx-auto max-w-6xl px-4 py-6">
      {/* marker: switches the whole site to this family's colour (globals.css) */}
      <div data-theme={slug} hidden />

      <Link
        href="/"
        className="mb-4 inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
      >
        <ArrowLeftIcon className="size-4" />
        All fragrance families
      </Link>

      <header
        className="animate-rise relative overflow-hidden rounded-3xl p-8 text-white shadow-2xl shadow-black/40 ring-1 ring-white/20 sm:p-12"
        style={{ background: banner }}
      >
        <span className="absolute -right-16 -top-16 size-72 rounded-full bg-white/25 blur-3xl" />
        <span className="absolute inset-0 bg-gradient-to-r from-black/40 via-black/10 to-transparent" />
        <div className="relative max-w-md">
          <p className="text-xs uppercase tracking-[0.3em] text-white/80">
            {isAll ? "The collection" : "Fragrance family"}
          </p>
          <h1 className="mt-2 font-heading text-4xl font-semibold [text-shadow:0_2px_16px_rgba(0,0,0,0.35)] sm:text-5xl">
            {theme.name}
          </h1>
          <p className="mt-3 text-white/90">{theme.tagline}</p>
          <p className="mt-4 inline-block rounded-full bg-black/30 px-3 py-1 text-xs font-medium uppercase tracking-widest backdrop-blur">
            {products.length} fragrance{products.length === 1 ? "" : "s"}
          </p>
        </div>
        <div className="pointer-events-none absolute -bottom-2 right-4 hidden items-end sm:flex">
          {bannerBottles.map((s, i) => {
            const th = getTheme(s, nameOf(s));
            return (
              <PerfumeBottle
                key={`${s}-${i}`}
                name={th.name}
                brand="ScentAI"
                from={th.from}
                to={th.to}
                className={`bottle-float -ml-8 drop-shadow-2xl ${
                  i === 1 ? "z-10 w-32 lg:w-36" : "w-24 lg:w-28"
                }`}
              />
            );
          })}
        </div>
      </header>

      {/* jump to another family */}
      <nav className="mt-5 flex flex-wrap gap-2" aria-label="Fragrance families">
        {[...categories.map((c) => c.slug), "all"].map((s) => {
          const th = getTheme(s, nameOf(s));
          const active = s === slug;
          return (
            <Link
              key={s}
              href={`/category/${s}`}
              className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-sm transition-all hover:-translate-y-0.5 ${
                active
                  ? "border-transparent text-white shadow-lg"
                  : "border-border text-muted-foreground hover:text-foreground"
              }`}
              style={
                active
                  ? { background: `linear-gradient(120deg, ${th.from}, ${th.to})` }
                  : undefined
              }
            >
              <span
                className="size-2.5 rounded-full"
                style={{ background: `linear-gradient(135deg, ${th.from}, ${th.to})` }}
              />
              {s === "all" ? "Browse all" : th.name}
            </Link>
          );
        })}
      </nav>

      <section className="mt-6">
        <Suspense fallback={<div className="h-8" />}>
          <ProductFilters categories={categories} hideCategory={!isAll} />
        </Suspense>

        {products.length === 0 ? (
          <div className="mt-10 rounded-2xl border border-dashed p-12 text-center">
            <p className="font-heading text-lg font-medium">No fragrances match your filters</p>
            <p className="mt-1 text-sm text-muted-foreground">
              Try clearing your search or price range.
            </p>
          </div>
        ) : (
          <div className="mt-5 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
            {products.map((p, i) => (
              <div
                key={p.id}
                className="animate-rise"
                style={{ animationDelay: `${Math.min(i, 12) * 50}ms` }}
              >
                <ProductCard product={p} />
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
