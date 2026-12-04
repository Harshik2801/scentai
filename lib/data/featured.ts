/**
 * Default featured perfumes for the home page hero.
 *
 * The LIVE list is stored in the database (table FeaturedProduct) so an admin can
 * change which perfumes are featured, their order, tag and colours. This file is
 * only used (1) by prisma/seed.ts to create the first rows and (2) as the fallback
 * when the database is unreachable. Keep it import-free so the seed can load it.
 * Slugs must exist in lib/data/catalog.ts.
 */
export type FeaturedConfig = {
  slug: string;
  tag: "New Launch" | "Best Seller";
  from: string; // liquid gradient top (hex)
  to: string; // liquid gradient bottom (hex)
  glow: string; // background glow colour (hex)
};

export const featuredConfig: FeaturedConfig[] = [
  { slug: "oudh-royale", tag: "Best Seller", from: "#fbbf24", to: "#7c2d12", glow: "#f59e0b" },
  { slug: "rose-eternelle", tag: "New Launch", from: "#fda4af", to: "#9f1239", glow: "#fb7185" },
  { slug: "sea-salt-air", tag: "New Launch", from: "#67e8f9", to: "#0e7490", glow: "#22d3ee" },
  { slug: "amber-nights", tag: "Best Seller", from: "#fdba74", to: "#7f1d1d", glow: "#fb923c" },
];
