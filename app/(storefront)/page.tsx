import { redirect } from "next/navigation";
import { FeaturedHero, type FeaturedItem } from "@/components/featured-hero";
import { NotesMarquee } from "@/components/notes-marquee";
import { CategoryTiles } from "@/components/category-tiles";
import { getProducts, getCategories, getFeatured } from "@/lib/products";

export const metadata = { title: "Shop luxury fragrances" };

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;

  // Old filter links (/?category=woody, /?q=rose) now live on category pages.
  const legacy = ["category", "q", "min", "max", "sort"].some((k) => typeof sp[k] === "string");
  if (legacy) {
    const rest = new URLSearchParams();
    for (const k of ["q", "min", "max", "sort"]) {
      if (typeof sp[k] === "string") rest.set(k, sp[k] as string);
    }
    const cat = typeof sp.category === "string" ? sp.category : "all";
    const qs = rest.toString();
    redirect(`/category/${cat}${qs ? `?${qs}` : ""}`);
  }

  const [all, categories, featuredRows] = await Promise.all([
    getProducts(),
    getCategories(),
    getFeatured(),
  ]);

  // Which perfumes are featured, their tag, order and colours come from the database.
  const featured: FeaturedItem[] = featuredRows.map(({ tag, from, to, glow, product: p }) => ({
    tag,
    from,
    to,
    glow,
    product: {
      id: p.id,
      slug: p.slug,
      name: p.name,
      brand: p.brand,
      description: p.description,
      notes: p.notes,
      sizeMl: p.sizeMl,
      priceCents: p.priceCents,
      stock: p.stock,
      gender: p.genderName,
      rating: p.rating,
      reviewCount: p.reviewCount,
      images: p.images.map((i) => ({ url: i.url })),
    },
  }));
  const counts: Record<string, number> = {};
  for (const p of all) counts[p.category.slug] = (counts[p.category.slug] ?? 0) + 1;

  return (
    <div className="mx-auto max-w-6xl px-4 py-6">
      {featured.length > 0 && <FeaturedHero items={featured} />}
      <NotesMarquee />
      <CategoryTiles categories={categories} counts={counts} total={all.length} />
    </div>
  );
}
