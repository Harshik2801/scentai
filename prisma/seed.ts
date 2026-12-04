import { PrismaClient, Role } from "@prisma/client";
import bcrypt from "bcryptjs";
import { categories, products } from "../lib/data/catalog";
import { featuredConfig } from "../lib/data/featured";
import { storeReviews } from "../lib/data/store-reviews";

/**
 * Seeds PostgreSQL with the sample catalog and the admin user.
 *
 * Requires a running database + applied migration:
 *   npx prisma migrate dev --name init
 *   npm run db:seed
 *
 * Source of truth for the catalog is lib/data/catalog.ts, shared with the
 * runtime sample-data fallback so the live DB and the fallback stay in sync.
 */
const prisma = new PrismaClient();

async function main() {
  console.log("Seeding ScentAI database…");

  // Editable dropdown lists (the migration creates the same rows; upsert keeps renames).
  for (const g of [
    { slug: "women", name: "Women" },
    { slug: "men", name: "Men" },
    { slug: "unisex", name: "Unisex" },
  ]) {
    await prisma.gender.upsert({ where: { slug: g.slug }, update: {}, create: g });
  }
  const TAGS = { "New Launch": "NEW_LAUNCH", "Best Seller": "BEST_SELLER" } as const;
  for (const [name, slug] of Object.entries(TAGS)) {
    await prisma.featuredTag.upsert({ where: { slug }, update: {}, create: { slug, name } });
  }

  for (const c of categories) {
    await prisma.category.upsert({
      where: { slug: c.slug },
      update: { name: c.name },
      create: { id: c.id, name: c.name, slug: c.slug },
    });
  }

  for (const p of products) {
    await prisma.product.upsert({
      where: { slug: p.slug },
      update: {},
      create: {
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
        // A create that uses `connect` for one relation must use it for all of them.
        genderOption: { connect: { slug: p.gender } },
        rating: p.rating,
        category: { connect: { slug: p.categorySlug } },
        images: {
          create: p.images.map((i) => ({
            id: i.id,
            url: i.url,
            altText: i.altText,
          })),
        },
        reviews: {
          create: p.reviews.map((r) => ({
            id: r.id,
            rating: r.rating,
            title: r.title,
            body: r.body,
            authorName: r.authorName,
            createdAt: new Date(r.createdAt),
          })),
        },
      },
    });
  }

  // Reviews are also upserted one by one, so reviews added to the catalog later (for
  // example lib/data/extra-reviews.ts) reach an already-seeded database. Product.rating
  // stays as authored in the catalog.
  let reviewCount = 0;
  for (const p of products) {
    const product = await prisma.product.findUnique({ where: { slug: p.slug }, select: { id: true } });
    if (!product) continue;
    for (const r of p.reviews) {
      await prisma.review.upsert({
        where: { id: r.id },
        // Only the date is refreshed, so corrected sample dates reach an already-seeded database.
        update: { createdAt: new Date(r.createdAt) },
        create: {
          id: r.id,
          productId: product.id,
          rating: r.rating,
          title: r.title,
          body: r.body,
          authorName: r.authorName,
          createdAt: new Date(r.createdAt),
        },
      });
      reviewCount++;
    }
  }

  // Featured hero perfumes. update: {} keeps any edits an admin made later.
  for (const [position, f] of featuredConfig.entries()) {
    const product = await prisma.product.findUnique({ where: { slug: f.slug } });
    if (!product) continue;
    await prisma.featuredProduct.upsert({
      where: { productId: product.id },
      update: {},
      create: {
        productId: product.id,
        tag: TAGS[f.tag],
        position,
        colorFrom: f.from,
        colorTo: f.to,
        glow: f.glow,
      },
    });
  }

  // Sample store (service) reviews for the footer and /reviews. update: {} keeps edits.
  for (const r of storeReviews) {
    await prisma.storeReview.upsert({
      where: { id: r.id },
      update: {},
      create: { ...r, createdAt: new Date(r.createdAt) },
    });
  }

  const adminEmail = process.env.ADMIN_SEED_EMAIL ?? "admin@scentai.test";
  const adminPassword = process.env.ADMIN_SEED_PASSWORD ?? "admin12345";
  await prisma.user.upsert({
    where: { email: adminEmail },
    update: {},
    create: {
      email: adminEmail,
      name: "Store Admin",
      role: Role.ADMIN,
      passwordHash: await bcrypt.hash(adminPassword, 10),
    },
  });

  console.log(
    `Seeded ${categories.length} categories, ${products.length} products, ${reviewCount} product reviews, ${featuredConfig.length} featured perfumes, ${storeReviews.length} store reviews and the admin user (${adminEmail}).`,
  );
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
