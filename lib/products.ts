import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  categories as catalogCategories,
  products as catalogProducts,
  type ProductSeed,
} from "@/lib/data/catalog";
import { featuredConfig } from "@/lib/data/featured";

/**
 * Product data-access layer.
 *
 * Each query tries PostgreSQL via Prisma first. If the database is not
 * configured or not reachable (e.g. Postgres not installed yet), it falls back
 * to the in-memory sample catalog (lib/data/catalog.ts) so the storefront keeps
 * working. The moment a migration + seed have run against a live Postgres, the
 * same code paths return real data with no changes.
 *
 * This implements the "graceful degradation" principle from the architecture
 * plan and lets Tasks 1 & 2 be completed without a running database.
 */

export type ProductView = {
  id: string;
  slug: string;
  name: string;
  brand: string;
  description: string;
  notes: string[];
  sizeMl: number;
  priceCents: number;
  costCents: number;
  stock: number;
  gender: string; // slug of the Gender row
  genderName: string; // its display name ("Women")
  rating: number;
  reviewCount: number;
  category: { id: string; name: string; slug: string };
  images: { id: string; url: string; altText: string | null }[];
  reviews: {
    id: string;
    rating: number;
    title: string;
    body: string;
    authorName: string | null;
    createdAt: string;
  }[];
};

export type CategoryView = { id: string; name: string; slug: string };

export type ProductQuery = {
  q?: string;
  category?: string; // category slug
  sort?: "newest" | "price-asc" | "price-desc" | "rating";
  min?: number; // price in whole dollars
  max?: number; // price in whole dollars
};

// Cache a known-broken DB for the lifetime of this process so we don't retry a
// failing connection on every request.
let dbUnavailable = false;

function dbConfigured(): boolean {
  const url = process.env.DATABASE_URL;
  return !!url && !url.includes("placeholder");
}

/** Run a Prisma query, or return `fallback` when the database is not available. */
export async function withFallback<T>(dbFn: () => Promise<T>, fallback: T): Promise<T> {
  if (dbUnavailable || !dbConfigured()) return fallback;
  try {
    return await dbFn();
  } catch (err) {
    dbUnavailable = true;
    console.warn(
      "[products] Prisma unavailable — serving sample data:",
      (err as Error).message,
    );
    return fallback;
  }
}

// --- mappers -------------------------------------------------------------

function seedToView(p: ProductSeed): ProductView {
  const cat = catalogCategories.find((c) => c.slug === p.categorySlug)!;
  return {
    id: p.id,
    slug: p.slug,
    name: p.name,
    brand: p.brand,
    description: p.description,
    notes: p.notes,
    sizeMl: p.sizeMl,
    priceCents: p.priceCents,
    costCents: p.costCents,
    stock: p.stock,
    gender: p.gender,
    genderName: p.gender.charAt(0).toUpperCase() + p.gender.slice(1),
    rating: p.rating,
    reviewCount: p.reviews.length,
    category: { id: cat.id, name: cat.name, slug: cat.slug },
    images: p.images,
    reviews: p.reviews.map((r) => ({
      id: r.id,
      rating: r.rating,
      title: r.title,
      body: r.body,
      authorName: r.authorName,
      createdAt: r.createdAt,
    })),
  };
}

/** A product row as loaded by getProducts (reviews only counted) or getProductBySlug (full reviews). */
type DbProduct = Prisma.ProductGetPayload<{
  include: { category: true; images: true; genderOption: true };
}> & {
  reviews?: (Prisma.ReviewGetPayload<object> & { author?: { name: string | null } | null })[];
  _count?: { reviews: number };
};

function mapPrisma(p: DbProduct): ProductView {
  return {
    id: p.id,
    slug: p.slug,
    name: p.name,
    brand: p.brand,
    description: p.description,
    notes: p.notes,
    sizeMl: p.sizeMl,
    priceCents: p.priceCents,
    costCents: p.costCents,
    stock: p.stock,
    gender: p.gender,
    genderName: p.genderOption.name,
    rating: p.rating,
    reviewCount: p._count?.reviews ?? p.reviews?.length ?? 0,
    category: { id: p.category.id, name: p.category.name, slug: p.category.slug },
    images: p.images.map((i) => ({ id: i.id, url: i.url, altText: i.altText })),
    reviews: (p.reviews ?? []).map((r) => ({
      id: r.id,
      rating: r.rating,
      title: r.title,
      body: r.body,
      authorName: r.authorName ?? r.author?.name ?? null,
      createdAt: r.createdAt.toISOString(),
    })),
  };
}

// --- queries -------------------------------------------------------------

export async function getProducts(q: ProductQuery = {}): Promise<ProductView[]> {
  const fallback = filterAndSortCatalog(q);
  return withFallback(async () => {
    const where: Prisma.ProductWhereInput = {};
    if (q.category) where.category = { slug: q.category };
    if (q.min != null || q.max != null) {
      where.priceCents = {
        ...(q.min != null ? { gte: Math.round(q.min * 100) } : {}),
        ...(q.max != null ? { lte: Math.round(q.max * 100) } : {}),
      };
    }
    if (q.q) {
      where.OR = [
        { name: { contains: q.q, mode: "insensitive" } },
        { brand: { contains: q.q, mode: "insensitive" } },
        { description: { contains: q.q, mode: "insensitive" } },
      ];
    }
    // The name tiebreaker keeps the order stable when many rows share a value.
    const orderBy: Prisma.ProductOrderByWithRelationInput[] =
      q.sort === "price-asc"
        ? [{ priceCents: "asc" }, { name: "asc" }]
        : q.sort === "price-desc"
          ? [{ priceCents: "desc" }, { name: "asc" }]
          : q.sort === "rating"
            ? [{ rating: "desc" }, { name: "asc" }]
            : [{ createdAt: "desc" }, { name: "asc" }];
    const rows = await prisma.product.findMany({
      where,
      orderBy,
      // Lists only need the review COUNT, not every review row.
      include: {
        category: true,
        images: true,
        genderOption: true,
        _count: { select: { reviews: true } },
      },
    });
    return rows.map(mapPrisma);
  }, fallback);
}

export async function getProductBySlug(slug: string): Promise<ProductView | null> {
  const seed = catalogProducts.find((p) => p.slug === slug);
  const fallback = seed ? seedToView(seed) : null;
  return withFallback(async () => {
    const p = await prisma.product.findUnique({
      where: { slug },
      include: {
        category: true,
        images: true,
        genderOption: true,
        reviews: { orderBy: { createdAt: "desc" }, include: { author: { select: { name: true } } } },
      },
    });
    return p ? mapPrisma(p) : null;
  }, fallback);
}

// --- featured (home page hero) -------------------------------------------

export type FeaturedView = {
  tag: string; // display name of the FeaturedTag row, e.g. "New Launch"
  from: string;
  to: string;
  glow: string;
  product: ProductView;
};

const HEX_COLOR = /^#[0-9a-f]{6}$/i;
// Neutral gold/rose defaults if a stored colour is malformed.
const DEFAULT_COLORS = { from: "#fde68a", to: "#9d174d", glow: "#f0abfc" };
const safeColor = (value: string, fallback: string) =>
  HEX_COLOR.test(value) ? value : fallback;

/**
 * The perfumes shown in the hero carousel, in display order. Admins control the
 * list through the FeaturedProduct table. An empty table means nothing is featured
 * (the hero is hidden); the static defaults are used only if the database is down.
 */
export async function getFeatured(): Promise<FeaturedView[]> {
  const fallback: FeaturedView[] = featuredConfig.flatMap((f) => {
    const seed = catalogProducts.find((p) => p.slug === f.slug);
    return seed
      ? [{ tag: f.tag, from: f.from, to: f.to, glow: f.glow, product: seedToView(seed) }]
      : [];
  });

  return withFallback(async () => {
    const rows = await prisma.featuredProduct.findMany({
      orderBy: [{ position: "asc" }, { createdAt: "asc" }],
      include: {
        tagOption: { select: { name: true } },
        product: {
          include: {
            category: true,
            images: true,
            genderOption: true,
            _count: { select: { reviews: true } },
          },
        },
      },
    });
    return rows.map((r) => ({
      tag: r.tagOption.name,
      from: safeColor(r.colorFrom, DEFAULT_COLORS.from),
      to: safeColor(r.colorTo, DEFAULT_COLORS.to),
      glow: safeColor(r.glow, DEFAULT_COLORS.glow),
      product: mapPrisma(r.product),
    }));
  }, fallback);
}

export async function getCategories(): Promise<CategoryView[]> {
  return withFallback(async () => {
    const cats = await prisma.category.findMany({ orderBy: { name: "asc" } });
    return cats.map((c) => ({ id: c.id, name: c.name, slug: c.slug }));
  }, catalogCategories);
}
// --- in-memory filtering of the sample catalog (fallback) ----------------

function filterAndSortCatalog(q: ProductQuery): ProductView[] {
  let list = catalogProducts.map(seedToView);
  if (q.category) list = list.filter((p) => p.category.slug === q.category);
  if (q.q) {
    const term = q.q.toLowerCase();
    list = list.filter(
      (p) =>
        p.name.toLowerCase().includes(term) ||
        p.brand.toLowerCase().includes(term) ||
        p.description.toLowerCase().includes(term) ||
        p.notes.some((n) => n.toLowerCase().includes(term)),
    );
  }
  if (q.min != null) list = list.filter((p) => p.priceCents >= q.min! * 100);
  if (q.max != null) list = list.filter((p) => p.priceCents <= q.max! * 100);
  switch (q.sort) {
    case "price-asc":
      list.sort((a, b) => a.priceCents - b.priceCents);
      break;
    case "price-desc":
      list.sort((a, b) => b.priceCents - a.priceCents);
      break;
    case "rating":
      list.sort((a, b) => b.rating - a.rating);
      break;
    default:
      // newest: keep the catalog's authored order (newest first in the file)
      break;
  }
  return list;
}
