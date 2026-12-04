import { extraReviews } from "./extra-reviews";
import { sentimentReviewsFor } from "./sentiment-reviews";
/**
 * ScentAI sample catalog.
 *
 * This single dataset is used in two ways:
 *   1. Runtime fallback: when PostgreSQL is unavailable, lib/products.ts serves
 *      these objects so the storefront is fully browsable today (Task 1/2).
 *   2. Seed source: prisma/seed.ts upserts these rows into PostgreSQL once it is
 *      running, so the live DB and the fallback stay in sync.
 *
 * Keep this file import-free so the seed script (tsx, no path-alias resolver) can
 * import it via a relative path.
 */

export type CategorySeed = { id: string; name: string; slug: string };
export type ReviewSeed = {
  id: string;
  rating: number;
  title: string;
  body: string;
  authorName: string;
  createdAt: string; // ISO date
};
export type ImageSeed = { id: string; url: string; altText: string };
export type ProductSeed = {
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
  gender: "women" | "men" | "unisex";
  rating: number;
  categorySlug: string;
  images: ImageSeed[];
  reviews: ReviewSeed[];
};

export const categories: CategorySeed[] = [
  { id: "cat-floral", name: "Floral", slug: "floral" },
  { id: "cat-woody", name: "Woody", slug: "woody" },
  { id: "cat-oriental", name: "Oriental", slug: "oriental" },
  { id: "cat-fresh", name: "Fresh", slug: "fresh" },
  { id: "cat-citrus", name: "Citrus", slug: "citrus" },
];

function images(slug: string, label: string): ImageSeed[] {
  return [1, 2, 3].map((i) => ({
    id: `${slug}-img-${i}`,
    url: `https://picsum.photos/seed/${slug}-${i}/900/900`,
    altText: `${label} — view ${i}`,
  }));
}

function review(
  id: string,
  rating: number,
  title: string,
  body: string,
  authorName: string,
  createdAt: string,
): ReviewSeed {
  return { id, rating, title, body, authorName, createdAt };
}

export const products: ProductSeed[] = [
  // ---------------------------------------------------------------- Floral
  {
    id: "p-rose-eternelle",
    slug: "rose-eternelle",
    name: "Rose Éternelle",
    brand: "Maison Lumière",
    description:
      "A romantic bouquet of Damask rose and peony, softened with white musk. An enduring, elegant floral signature for evening wear.",
    notes: ["Damask rose", "Peony", "White musk", "Iris"],
    sizeMl: 50,
    priceCents: 12900,
    costCents: 5200,
    stock: 24,
    gender: "women",
    rating: 4.6,
    categorySlug: "floral",
    images: images("rose-eternelle", "Rose Éternelle"),
    reviews: [
      review("rev-rose-1", 5, "My new signature", "Lasts all day and gets compliments everywhere I go.", "Priya M.", "2024-05-12"),
      review("rev-rose-2", 4, "Beautiful but pricey", "Gorgeous rose, slightly sweet. Wish the bottle were larger for the price.", "Sofia L.", "2024-06-02"),
    ],
  },
  {
    id: "p-peony-bloom",
    slug: "peony-bloom",
    name: "Peony Bloom",
    brand: "Aurora Scents",
    description:
      "Fresh-cut peony petals lifted with lychee and a whisper of pink pepper. A bright, youthful floral for spring.",
    notes: ["Peony", "Lychee", "Pink pepper", "Raspberry"],
    sizeMl: 50,
    priceCents: 8900,
    costCents: 3400,
    stock: 40,
    gender: "women",
    rating: 4.4,
    categorySlug: "floral",
    images: images("peony-bloom", "Peony Bloom"),
    reviews: [
      review("rev-peony-1", 4, "Perfect for daytime", "Light and fresh, great for the office. Doesn't last too long though.", "Anya R.", "2024-04-18"),
      review("rev-peony-2", 5, "So pretty", "Smells exactly like a flower shop. My favorite so far.", "Nadia K.", "2024-05-21"),
    ],
  },
  {
    id: "p-jasmine-veil",
    slug: "jasmine-veil",
    name: "Jasmine Veil",
    brand: "Néroli",
    description:
      "Night-blooming jasmine layered over sandalwood and a touch of tea. Sensual and airy at once.",
    notes: ["Jasmine", "Sandalwood", "Green tea", "Amber"],
    sizeMl: 75,
    priceCents: 14500,
    costCents: 6000,
    stock: 12,
    gender: "women",
    rating: 4.8,
    categorySlug: "floral",
    images: images("jasmine-veil", "Jasmine Veil"),
    reviews: [
      review("rev-jas-1", 5, "Intoxicating", "The jasmine is creamy and gorgeous. Worth every penny.", "Elena D.", "2024-03-30"),
      review("rev-jas-2", 4, "Elegant but strong", "Very heady — a little goes a long way. Beautiful bottle.", "Maya S.", "2024-05-09"),
    ],
  },
  {
    id: "p-lily-garden",
    slug: "lily-garden",
    name: "Lily Garden",
    brand: "Fleur & Co.",
    description:
      "Crisp lily of the valley with muguet and a soft powdery dry-down. A clean, classical white floral.",
    notes: ["Lily of the valley", "Muguet", "Heliotrope", "White musk"],
    sizeMl: 50,
    priceCents: 7900,
    costCents: 2800,
    stock: 33,
    gender: "women",
    rating: 4.2,
    categorySlug: "floral",
    images: images("lily-garden", "Lily Garden"),
    reviews: [
      review("rev-lily-1", 4, "Fresh and clean", "Reminds me of fresh linen. Longevity is just okay on me.", "Grace T.", "2024-02-14"),
    ],
  },
  {
    id: "p-wildflower-trail",
    slug: "wildflower-trail",
    name: "Wildflower Trail",
    brand: "Botanique",
    description:
      "A meadow of wildflowers — daisy, violet, and a grassy green accord. Unisex and effortlessly breezy.",
    notes: ["Violet", "Daisy", "Green accord", "Vetiver"],
    sizeMl: 50,
    priceCents: 9500,
    costCents: 3900,
    stock: 28,
    gender: "unisex",
    rating: 4.3,
    categorySlug: "floral",
    images: images("wildflower-trail", "Wildflower Trail"),
    reviews: [
      review("rev-wild-1", 4, "Fresh and unique", "Green and a little earthy. Great for spring walks.", "Sam P.", "2024-04-22"),
      review("rev-wild-2", 3, "Too green for me", "Smells very herbal on my skin. Might layer it with something sweet.", "Robin A.", "2024-06-01"),
    ],
  },
  // ---------------------------------------------------------------- Woody
  {
    id: "p-sandalwood-reserve",
    slug: "sandalwood-reserve",
    name: "Sandalwood Reserve",
    brand: "Maison Lumière",
    description:
      "Aged Mysore-style sandalwood, creamy and warm, with cedar and a hint of leather. A confident, grounding scent.",
    notes: ["Sandalwood", "Cedar", "Leather", "Vetiver"],
    sizeMl: 100,
    priceCents: 16500,
    costCents: 6800,
    stock: 15,
    gender: "men",
    rating: 4.7,
    categorySlug: "woody",
    images: images("sandalwood-reserve", "Sandalwood Reserve"),
    reviews: [
      review("rev-sand-1", 5, "Smooth and warm", "The sandalwood is buttery and lasts forever. My winter go-to.", "David C.", "2024-01-19"),
      review("rev-sand-2", 4, "Classic", "Very refined. A bit formal for everyday but lovely.", "Imran H.", "2024-03-11"),
    ],
  },
  {
    id: "p-cedar-smoke",
    slug: "cedar-smoke",
    name: "Cedar & Smoke",
    brand: "Atelier Noir",
    description:
      "Smoky cedarwood and birch tar over a dark amber base. Bold, atmospheric, and unmistakably nocturnal.",
    notes: ["Cedar", "Birch tar", "Amber", "Black pepper"],
    sizeMl: 75,
    priceCents: 11900,
    costCents: 4700,
    stock: 20,
    gender: "men",
    rating: 4.5,
    categorySlug: "woody",
    images: images("cedar-smoke", "Cedar & Smoke"),
    reviews: [
      review("rev-cedar-1", 5, "Campfire in a bottle", "Smoky and woody in the best way. Not for the shy.", "Leo F.", "2024-02-28"),
      review("rev-cedar-2", 3, "Very smoky", "Powerful. Two sprays max or it overwhelms a room.", "Tom B.", "2024-05-17"),
    ],
  },
  {
    id: "p-oudh-royale",
    slug: "oudh-royale",
    name: "Oudh Royale",
    brand: "Néroli",
    description:
      "Precious agarwood wrapped in rose and saffron. Rich, resinous, and regal — a statement scent.",
    notes: ["Oud", "Rose", "Saffron", "Amber"],
    sizeMl: 50,
    priceCents: 21000,
    costCents: 9500,
    stock: 8,
    gender: "men",
    rating: 4.9,
    categorySlug: "woody",
    images: images("oudh-royale", "Oudh Royale"),
    reviews: [
      review("rev-oud-1", 5, "Luxurious", "Deep, complex oud that smells expensive. Beast projection.", "Karim N.", "2024-04-03"),
      review("rev-oud-2", 5, "Worth the splurge", "The rose-oud balance is perfect. Lasts on clothes for days.", "Vikram J.", "2024-06-20"),
    ],
  },
  {
    id: "p-vetiver-roots",
    slug: "vetiver-roots",
    name: "Vetiver Roots",
    brand: "Botanique",
    description:
      "Earthy Haitian vetiver with grapefruit and a smoky tobacco dry-down. Clean yet deeply rooted.",
    notes: ["Vetiver", "Grapefruit", "Tobacco", "Iris"],
    sizeMl: 100,
    priceCents: 9900,
    costCents: 4100,
    stock: 30,
    gender: "unisex",
    rating: 4.4,
    categorySlug: "woody",
    images: images("vetiver-roots", "Vetiver Roots"),
    reviews: [
      review("rev-vet-1", 4, "Earthy and fresh", "The grapefruit keeps it bright. Great office scent.", "Hana W.", "2024-03-22"),
    ],
  },
  {
    id: "p-pine-ember",
    slug: "pine-ember",
    name: "Pine Ember",
    brand: "Aurora Scents",
    description:
      "Crushed pine needles and a glowing amber heart with a hint of clove. A walk through a winter forest.",
    notes: ["Pine", "Amber", "Clove", "Balsam"],
    sizeMl: 75,
    priceCents: 10500,
    costCents: 4400,
    stock: 18,
    gender: "men",
    rating: 4.3,
    categorySlug: "woody",
    images: images("pine-ember", "Pine Ember"),
    reviews: [
      review("rev-pine-1", 4, "Cozy winter scent", "Smells like a cabin in the snow. Warming.", "Noah K.", "2024-01-08"),
      review("rev-pine-2", 3, "Nice but pine-forward", "Very coniferous; layering helps. Decent longevity.", "Eli R.", "2024-02-19"),
    ],
  },
  // ---------------------------------------------------------------- Oriental
  {
    id: "p-amber-nights",
    slug: "amber-nights",
    name: "Amber Nights",
    brand: "Néroli",
    description:
      "Warm amber and vanilla glazed with incense and a touch of rose. Opulent, cozy, and quietly seductive.",
    notes: ["Amber", "Vanilla", "Incense", "Rose"],
    sizeMl: 50,
    priceCents: 13500,
    costCents: 5600,
    stock: 22,
    gender: "women",
    rating: 4.7,
    categorySlug: "oriental",
    images: images("amber-nights", "Amber Nights"),
    reviews: [
      review("rev-amb-1", 5, "Warm and luxurious", "Like wrapping up in a soft blanket. Projects beautifully.", "Lena G.", "2024-03-14"),
      review("rev-amb-2", 4, "Gourmand-adjacent", "Slightly sweet vanilla. Longevity is excellent.", "Mira S.", "2024-05-26"),
    ],
  },
  {
    id: "p-spice-bazaar",
    slug: "spice-bazaar",
    name: "Spice Bazaar",
    brand: "Atelier Noir",
    description:
      "Cardamom, cinnamon, and clove over a resinous amber base. A vibrant, exotic oriental for the bold.",
    notes: ["Cardamom", "Cinnamon", "Clove", "Amber"],
    sizeMl: 75,
    priceCents: 11900,
    costCents: 4900,
    stock: 17,
    gender: "unisex",
    rating: 4.5,
    categorySlug: "oriental",
    images: images("spice-bazaar", "Spice Bazaar"),
    reviews: [
      review("rev-spice-1", 5, "Spicy and warm", "Cardamom pops instantly. Unique and memorable.", "Omar Z.", "2024-04-09"),
    ],
  },
  {
    id: "p-vanilla-smoke",
    slug: "vanilla-smoke",
    name: "Vanilla Smoke",
    brand: "Maison Lumière",
    description:
      "Madagascan vanilla swirled with smoke and tonka bean. Sweet but with an edge — comfort with a secret.",
    notes: ["Vanilla", "Smoke", "Tonka bean", "Benzoin"],
    sizeMl: 50,
    priceCents: 12500,
    costCents: 5200,
    stock: 26,
    gender: "unisex",
    rating: 4.6,
    categorySlug: "oriental",
    images: images("vanilla-smoke", "Vanilla Smoke"),
    reviews: [
      review("rev-van-1", 5, "Addictive", "Smells like a vanilla candle but better. So cozy.", "Zoe M.", "2024-02-02"),
      review("rev-van-2", 4, "Sweet and smoky", "The smoke keeps it from being too gourmand. Lasts hours.", "Caleb D.", "2024-04-15"),
    ],
  },
  {
    id: "p-saffron-dream",
    slug: "saffron-dream",
    name: "Saffron Dream",
    brand: "Aurora Scents",
    description:
      "Precious saffron threaded through rose and oud. Golden, spicy, and slightly powdery.",
    notes: ["Saffron", "Rose", "Oud", "Honey"],
    sizeMl: 50,
    priceCents: 17900,
    costCents: 7400,
    stock: 10,
    gender: "women",
    rating: 4.8,
    categorySlug: "oriental",
    images: images("saffron-dream", "Saffron Dream"),
    reviews: [
      review("rev-saf-1", 5, "Golden and rich", "The saffron is unmistakable. Feels like luxury in a bottle.", "Ines B.", "2024-05-05"),
    ],
  },
  {
    id: "p-patchouli-velvet",
    slug: "patchouli-velvet",
    name: "Patchouli Velvet",
    brand: "Botanique",
    description:
      "Dark patchouli smoothed with cocoa and a creamy sandalwood dry-down. Earthy luxury with a soft finish.",
    notes: ["Patchouli", "Cocoa", "Sandalwood", "Vanilla"],
    sizeMl: 75,
    priceCents: 10900,
    costCents: 4500,
    stock: 19,
    gender: "unisex",
    rating: 4.4,
    categorySlug: "oriental",
    images: images("patchouli-velvet", "Patchouli Velvet"),
    reviews: [
      review("rev-pat-1", 4, "Earthy and smooth", "The cocoa softens the patchouli nicely. Not hippie-ish at all.", "Quinn L.", "2024-03-01"),
      review("rev-pat-2", 3, "Polarizing", "Loved by some, too earthy for others. Try before you buy.", "Rae F.", "2024-05-11"),
    ],
  },
  // ---------------------------------------------------------------- Fresh
  {
    id: "p-sea-salt-air",
    slug: "sea-salt-air",
    name: "Sea Salt Air",
    brand: "Aurora Scents",
    description:
      "Salty sea spray, driftwood, and a cool marine breeze. Crisp, clean, and endlessly easy to wear.",
    notes: ["Sea salt", "Marine accord", "Driftwood", "Bergamot"],
    sizeMl: 100,
    priceCents: 8900,
    costCents: 3600,
    stock: 44,
    gender: "unisex",
    rating: 4.5,
    categorySlug: "fresh",
    images: images("sea-salt-air", "Sea Salt Air"),
    reviews: [
      review("rev-sea-1", 5, "Like the ocean", "Fresh without being soapy. My everyday summer scent.", "Yuki T.", "2024-04-27"),
      review("rev-sea-2", 3, "Light longevity", "Smells great but fades in two hours. Reapply often.", "Marco V.", "2024-06-05"),
    ],
  },
  {
    id: "p-morning-dew",
    slug: "morning-dew",
    name: "Morning Dew",
    brand: "Botanique",
    description:
      "Damp green leaves, cucumber, and a soft white floral heart. The cool hush of a garden at dawn.",
    notes: ["Green leaves", "Cucumber", "Lily", "Musk"],
    sizeMl: 50,
    priceCents: 7900,
    costCents: 3000,
    stock: 36,
    gender: "women",
    rating: 4.2,
    categorySlug: "fresh",
    images: images("morning-dew", "Morning Dew"),
    reviews: [
      review("rev-dew-1", 4, "Very fresh", "Crisp and clean, perfect for hot days. A bit fleeting.", "Aria N.", "2024-03-18"),
    ],
  },
  {
    id: "p-cotton-linen",
    slug: "cotton-linen",
    name: "Cotton Linen",
    brand: "Fleur & Co.",
    description:
      "Sun-dried linen, soft iris, and a whisper of white musk. Clean, comforting, and quietly elegant.",
    notes: ["Linen", "Iris", "White musk", "Aldehydes"],
    sizeMl: 75,
    priceCents: 8500,
    costCents: 3300,
    stock: 39,
    gender: "unisex",
    rating: 4.3,
    categorySlug: "fresh",
    images: images("cotton-linen", "Cotton Linen"),
    reviews: [
      review("rev-cot-1", 4, "Like clean laundry", "Soft and inoffensive. Great for sensitive noses.", "Dev P.", "2024-02-25"),
      review("rev-cot-2", 5, "My office scent", "Subtle and clean. People always ask what it is.", "Mina O.", "2024-05-14"),
    ],
  },
  {
    id: "p-rainforest",
    slug: "rainforest",
    name: "Rainforest",
    brand: "Maison Lumière",
    description:
      "Petrichor, fern, and damp earth brightened by galbanum. The green stillness after a tropical rain.",
    notes: ["Petrichor", "Fern", "Galbanum", "Vetiver"],
    sizeMl: 100,
    priceCents: 11500,
    costCents: 4800,
    stock: 21,
    gender: "unisex",
    rating: 4.4,
    categorySlug: "fresh",
    images: images("rainforest", "Rainforest"),
    reviews: [
      review("rev-rain-1", 5, "Smells like rain", "Uncannily like wet earth and leaves. Love it.", "Tara S.", "2024-04-10"),
    ],
  },
  {
    id: "p-green-tea-retreat",
    slug: "green-tea-retreat",
    name: "Green Tea Retreat",
    brand: "Néroli",
    description:
      "Steeped green tea with mint and bergamot over a calm cedar base. Serene, clean, and quietly uplifting.",
    notes: ["Green tea", "Mint", "Bergamot", "Cedar"],
    sizeMl: 75,
    priceCents: 9900,
    costCents: 4100,
    stock: 31,
    gender: "unisex",
    rating: 4.5,
    categorySlug: "fresh",
    images: images("green-tea-retreat", "Green Tea Retreat"),
    reviews: [
      review("rev-tea-1", 5, "Calming and fresh", "Like a spa in a bottle. Perfect for mornings.", "Lina H.", "2024-03-07"),
      review("rev-tea-2", 4, "Refreshing", "Light and clean. Reapply midday and you're set.", "Ben C.", "2024-05-20"),
    ],
  },
  // ---------------------------------------------------------------- Citrus
  {
    id: "p-bergamot-sun",
    slug: "bergamot-sun",
    name: "Bergamot Sun",
    brand: "Aurora Scents",
    description:
      "Sparkling Calabrian bergamot with neroli and a warm cedar dry-down. A bright burst of Mediterranean sun.",
    notes: ["Bergamot", "Neroli", "Cedar", "Musk"],
    sizeMl: 100,
    priceCents: 9500,
    costCents: 3900,
    stock: 38,
    gender: "unisex",
    rating: 4.6,
    categorySlug: "citrus",
    images: images("bergamot-sun", "Bergamot Sun"),
    reviews: [
      review("rev-ber-1", 5, "Summer in a bottle", "Zesty and uplifting. My favorite warm-weather scent.", "Ava L.", "2024-04-01"),
      review("rev-ber-2", 4, "Bright but light", "Beautiful opening, fades to a clean musk. Reapply for evenings.", "Jack M.", "2024-06-12"),
    ],
  },
  {
    id: "p-lemon-grove",
    slug: "lemon-grove",
    name: "Lemon Grove",
    brand: "Fleur & Co.",
    description:
      "Sicilian lemon and verbena with a soft floral heart. Effervescent, juicy, and charmingly simple.",
    notes: ["Lemon", "Verbena", "Jasmine", "Musk"],
    sizeMl: 75,
    priceCents: 7900,
    costCents: 3000,
    stock: 42,
    gender: "women",
    rating: 4.3,
    categorySlug: "citrus",
    images: images("lemon-grove", "Lemon Grove"),
    reviews: [
      review("rev-lem-1", 4, "Zesty and fun", "Smells like fresh lemonade. Great casual scent.", "Sara D.", "2024-03-29"),
    ],
  },
  {
    id: "p-grapefruit-zest",
    slug: "grapefruit-zest",
    name: "Grapefruit Zest",
    brand: "Botanique",
    description:
      "Pink grapefruit and rosemary over a woody base. Tart, energetic, and effortlessly unisex.",
    notes: ["Pink grapefruit", "Rosemary", "Vetiver", "Mint"],
    sizeMl: 100,
    priceCents: 8900,
    costCents: 3500,
    stock: 35,
    gender: "unisex",
    rating: 4.4,
    categorySlug: "citrus",
    images: images("grapefruit-zest", "Grapefruit Zest"),
    reviews: [
      review("rev-grape-1", 5, "Energizing", "The grapefruit is so crisp. Wears well in heat.", "Iris W.", "2024-05-02"),
      review("rev-grape-2", 3, "Short-lived", "Lovely but gone in an hour. Wish it lasted.", "Owen P.", "2024-06-18"),
    ],
  },
  {
    id: "p-mandarin-splash",
    slug: "mandarin-splash",
    name: "Mandarin Splash",
    brand: "Atelier Noir",
    description:
      "Juicy mandarin with cardamom and a warm amber finish. A citrus with surprising depth for cooler evenings.",
    notes: ["Mandarin", "Cardamom", "Amber", "Sandalwood"],
    sizeMl: 75,
    priceCents: 10500,
    costCents: 4300,
    stock: 16,
    gender: "men",
    rating: 4.5,
    categorySlug: "citrus",
    images: images("mandarin-splash", "Mandarin Splash"),
    reviews: [
      review("rev-mand-1", 5, "Citrus with a twist", "The cardamom gives it warmth. More interesting than typical citrus.", "Nico R.", "2024-04-19"),
    ],
  },
];

// Two more written customer reviews per perfume (see extra-reviews.ts).
for (const p of products) p.reviews.push(...(extraReviews[p.slug] ?? []));
// Reviews with recurring complaints for the AI sentiment analysis (see sentiment-reviews.ts).
products.forEach((p, i) => p.reviews.push(...sentimentReviewsFor(i, p.slug, p.name)));
