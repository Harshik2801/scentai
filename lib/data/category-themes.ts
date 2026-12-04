/**
 * One colour theme per fragrance family. The same colours drive:
 *  - the home page tile,
 *  - the category page banner,
 *  - the bottle illustrations on product cards,
 * while the page-wide palette (background, buttons, cards) is set in
 * app/globals.css through `html:has([data-theme="<slug>"])`.
 * Keep the slugs in sync with lib/data/catalog.ts. "all" is the neutral
 * gold/rose theme used for "Browse all perfumes".
 */
export type CategoryTheme = {
  slug: string;
  name: string;
  tagline: string;
  from: string; // light end of the gradient / bottle liquid top
  to: string; // dark end of the gradient / bottle liquid bottom
  glow: string;
};

export const categoryThemes: Record<string, CategoryTheme> = {
  floral: {
    slug: "floral",
    name: "Floral",
    tagline: "Petals, blooms and soft romance",
    from: "#fda4af",
    to: "#be185d",
    glow: "#fb7185",
  },
  woody: {
    slug: "woody",
    name: "Woody",
    tagline: "Warm cedar, sandalwood and smoke",
    from: "#e0b072",
    to: "#5b3a1e",
    glow: "#d97706",
  },
  oriental: {
    slug: "oriental",
    name: "Oriental",
    tagline: "Amber, spice and incense after dark",
    from: "#c4b5fd",
    to: "#5b21b6",
    glow: "#8b5cf6",
  },
  fresh: {
    slug: "fresh",
    name: "Fresh",
    tagline: "Sea air, green leaves and clean linen",
    from: "#67e8f9",
    to: "#0f766e",
    glow: "#22d3ee",
  },
  citrus: {
    slug: "citrus",
    name: "Citrus",
    tagline: "Zest, sunshine and sparkling bergamot",
    from: "#fde047",
    to: "#ea580c",
    glow: "#facc15",
  },
  all: {
    slug: "all",
    name: "Browse all perfumes",
    tagline: "The complete collection, every family in one place",
    from: "#fde68a",
    to: "#9d174d",
    glow: "#f0abfc",
  },
};

/**
 * Theme for a category slug. Categories added in the admin panel have no entry here yet,
 * so they get the neutral colours with their own name and a generic tagline.
 */
export function getTheme(slug: string, name?: string): CategoryTheme {
  const known = categoryThemes[slug];
  if (known) return known;
  return {
    ...categoryThemes.all,
    slug,
    name: name ?? slug,
    tagline: "A new ScentAI fragrance family",
  };
}
