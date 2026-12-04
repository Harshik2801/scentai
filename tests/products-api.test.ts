import { describe, expect, it } from "vitest";
import { GET as listProducts } from "@/app/api/products/route";
import { GET as getProduct } from "@/app/api/products/[slug]/route";
import { prisma } from "@/lib/prisma";

type ListBody = {
  count: number;
  products: { slug: string; priceCents: number; rating: number; category: { slug: string } }[];
};

async function list(query = ""): Promise<{ status: number; body: ListBody }> {
  const res = await listProducts(new Request(`http://localhost/api/products${query}`));
  return { status: res.status, body: (await res.json()) as ListBody };
}

describe("GET /api/products", () => {
  it("is backed by PostgreSQL (seeded with 24 products)", async () => {
    // Guards against the sample-data fallback hiding a broken database.
    expect(await prisma.product.count()).toBe(24);
    const { body } = await list();
    expect(body.count).toBe(24);
  });

  it("filters by category", async () => {
    const { body } = await list("?category=woody");
    expect(body.count).toBe(5);
    expect(body.products.every((p) => p.category.slug === "woody")).toBe(true);
  });

  it("filters by price range (dollars)", async () => {
    const { body } = await list("?min=100&max=150");
    expect(body.count).toBeGreaterThan(0);
    for (const p of body.products) {
      expect(p.priceCents).toBeGreaterThanOrEqual(10_000);
      expect(p.priceCents).toBeLessThanOrEqual(15_000);
    }
  });

  it("searches name, brand and description case-insensitively", async () => {
    const { body } = await list("?q=OUDH");
    expect(body.products.map((p) => p.slug)).toContain("oudh-royale");
  });

  it("sorts by price ascending and descending", async () => {
    const asc = (await list("?sort=price-asc")).body.products.map((p) => p.priceCents);
    const desc = (await list("?sort=price-desc")).body.products.map((p) => p.priceCents);
    expect(asc).toEqual([...asc].sort((a, b) => a - b));
    expect(desc).toEqual([...desc].sort((a, b) => b - a));
  });

  it("sorts by rating, highest first", async () => {
    const ratings = (await list("?sort=rating")).body.products.map((p) => p.rating);
    expect(ratings).toEqual([...ratings].sort((a, b) => b - a));
  });

  it("combines filters", async () => {
    const { body } = await list("?category=fresh&max=90&sort=price-asc");
    expect(body.products.every((p) => p.category.slug === "fresh" && p.priceCents <= 9_000)).toBe(true);
  });

  it("rejects invalid query values with 400 instead of ignoring them", async () => {
    expect((await list("?min=abc")).status).toBe(400);
    expect((await list("?sort=cheapest")).status).toBe(400);
    expect((await list("?min=200&max=100")).status).toBe(400);
  });

  it("treats blank parameters as not provided", async () => {
    const { status, body } = await list("?category=&q=&min=");
    expect(status).toBe(200);
    expect(body.count).toBe(24);
  });
});

describe("GET /api/products/[slug]", () => {
  const call = (slug: string) =>
    getProduct(new Request(`http://localhost/api/products/${slug}`), {
      params: Promise.resolve({ slug }),
    });

  it("returns the product with category, images and reviews", async () => {
    const res = await call("oudh-royale");
    expect(res.status).toBe(200);
    const { product } = (await res.json()) as {
      product: { name: string; category: { slug: string }; images: unknown[]; reviews: unknown[] };
    };
    expect(product.name).toBe("Oudh Royale");
    expect(product.category.slug).toBe("woody");
    expect(product.images.length).toBe(3);
    expect(product.reviews.length).toBeGreaterThan(0);
  });

  it("returns 404 for an unknown slug", async () => {
    const res = await call("does-not-exist");
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "Product not found" });
  });
});
