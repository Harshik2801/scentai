import { afterAll, describe, expect, it } from "vitest";
import { getFeatured } from "@/lib/products";
import { prisma } from "@/lib/prisma";

afterAll(async () => {
  await prisma.$disconnect();
});

/** Runs `change`, then always puts the original row back so other tests see seed data. */
async function withEdit(
  slug: string,
  change: (id: string) => Promise<unknown>,
  check: () => Promise<void>,
) {
  const row = await prisma.featuredProduct.findFirstOrThrow({ where: { product: { slug } } });
  try {
    await change(row.id);
    await check();
  } finally {
    await prisma.featuredProduct.update({
      where: { id: row.id },
      data: {
        tag: row.tag,
        position: row.position,
        colorFrom: row.colorFrom,
        colorTo: row.colorTo,
        glow: row.glow,
      },
    });
  }
}

describe("featured hero perfumes (database driven)", () => {
  it("are stored in PostgreSQL in the seeded order", async () => {
    const rows = await prisma.featuredProduct.findMany({
      orderBy: { position: "asc" },
      include: { product: true },
    });
    expect(rows.map((r) => r.product.slug)).toEqual([
      "oudh-royale",
      "rose-eternelle",
      "sea-salt-air",
      "amber-nights",
    ]);
  });

  it("getFeatured returns products with tag labels and colours from the table", async () => {
    const featured = await getFeatured();
    expect(featured).toHaveLength(4);
    expect(featured[0].product.slug).toBe("oudh-royale");
    expect(featured[0].tag).toBe("Best Seller");
    expect(featured[1].tag).toBe("New Launch");
    for (const f of featured) {
      expect(f.from).toMatch(/^#[0-9a-f]{6}$/i);
      expect(f.product.priceCents).toBeGreaterThan(0);
      expect(f.product.category.slug).toBeTruthy();
    }
  });

  it("an admin can reorder the carousel by changing position", async () => {
    await withEdit(
      "amber-nights",
      (id) => prisma.featuredProduct.update({ where: { id }, data: { position: -1 } }),
      async () => {
        expect((await getFeatured())[0].product.slug).toBe("amber-nights");
      },
    );
    expect((await getFeatured())[0].product.slug).toBe("oudh-royale");
  });

  it("an admin can change the tag and bottle colours", async () => {
    await withEdit(
      "oudh-royale",
      (id) =>
        prisma.featuredProduct.update({
          where: { id },
          data: { tag: "NEW_LAUNCH", colorFrom: "#112233", colorTo: "#445566", glow: "#778899" },
        }),
      async () => {
        const first = (await getFeatured())[0];
        expect(first).toMatchObject({
          tag: "New Launch",
          from: "#112233",
          to: "#445566",
          glow: "#778899",
        });
      },
    );
  });

  it("adding and removing a row features and un-features a perfume", async () => {
    const product = await prisma.product.findUniqueOrThrow({ where: { slug: "jasmine-veil" } });
    const created = await prisma.featuredProduct.create({
      data: {
        productId: product.id,
        tag: "NEW_LAUNCH",
        position: 99,
        colorFrom: "#ffffff",
        colorTo: "#000000",
        glow: "#cccccc",
      },
    });
    try {
      const slugs = (await getFeatured()).map((f) => f.product.slug);
      expect(slugs).toHaveLength(5);
      expect(slugs.at(-1)).toBe("jasmine-veil");
    } finally {
      await prisma.featuredProduct.delete({ where: { id: created.id } });
    }
    expect(await getFeatured()).toHaveLength(4);
  });

  it("a malformed stored colour falls back to a safe default", async () => {
    await withEdit(
      "oudh-royale",
      (id) =>
        prisma.featuredProduct.update({
          where: { id },
          data: { colorFrom: "red; background:url(http://evil)" },
        }),
      async () => {
        const first = (await getFeatured())[0];
        expect(first.from).toBe("#fde68a");
      },
    );
  });
});
