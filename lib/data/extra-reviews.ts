import type { ReviewSeed } from "./catalog";

/**
 * Extra written customer reviews for every perfume (college project sample data).
 * Merged into the catalog in lib/data/catalog.ts, so they appear both in the seeded
 * database (prisma/seed.ts upserts them by id) and in the offline sample-data fallback.
 * Product.rating is left as authored in the catalog; these scores sit close to it.
 */
type Row = [rating: number, title: string, body: string, author: string, date: string];

const rows: Record<string, Row[]> = {
  "rose-eternelle": [
    [5, "Elegant every day", "A soft, powdery rose that never turns heavy. Perfect for the office.", "Ananya R.", "2025-02-14"],
    [4, "Lovely dry-down", "The opening is bright, but the iris and musk base is the best part.", "Clara W.", "2025-08-03"],
  ],
  "peony-bloom": [
    [5, "Fresh and happy", "Juicy lychee and peony. It feels like spring even in December.", "Meera P.", "2025-03-21"],
    [4, "Sweet but fun", "A little sweet for evenings, great for weekends and brunch.", "Hannah B.", "2025-09-10"],
  ],
  "jasmine-veil": [
    [5, "Pure luxury", "Creamy jasmine over sandalwood. I get asked what I am wearing all the time.", "Kavya N.", "2025-01-30"],
    [5, "Worth every rupee", "Lasts eight hours on my skin and the green tea keeps it airy.", "Olivia T.", "2025-07-18"],
  ],
  "lily-garden": [
    [4, "Clean and green", "Smells like fresh flowers on a dining table. Light and pleasant.", "Ritu S.", "2025-04-05"],
    [4, "Soft projection", "Beautiful, but it stays close to the skin. I reapply after lunch.", "Grace H.", "2025-10-02"],
  ],
  "wildflower-trail": [
    [4, "Walk in a meadow", "Violet and grass with an earthy vetiver finish. Very relaxing.", "Arjun K.", "2025-05-11"],
    [5, "Unisex done right", "My partner and I both wear it. It suits everyone.", "Sam D.", "2025-11-06"],
  ],
  "sandalwood-reserve": [
    [5, "Smooth and classy", "Creamy sandalwood with a hint of leather. My go-to for meetings.", "Vikram J.", "2025-02-02"],
    [4, "Great longevity", "Still there the next morning on my shirt. Slightly quiet at first.", "Lucas M.", "2025-08-27"],
  ],
  "cedar-smoke": [
    [5, "Campfire in a bottle", "Smoky birch and cedar, but wearable. Perfect for winter evenings.", "Rohan G.", "2025-01-12"],
    [4, "Bold opening", "The first ten minutes are strong; after that it is warm and cosy.", "Ethan F.", "2025-12-01"],
  ],
  "oudh-royale": [
    [5, "Royal indeed", "Rich oud with rose and saffron. Two sprays fill the room.", "Imran Q.", "2025-03-03"],
    [5, "A masterpiece", "The best oud I have tried at this price. Lasts all day and night.", "Farah A.", "2025-09-22"],
  ],
  "vetiver-roots": [
    [4, "Earthy and fresh", "Grapefruit on top, smoky vetiver underneath. Great in hot weather.", "Neil C.", "2025-06-14"],
    [5, "Signature scent", "Understated and confident. Nobody else at work smells like this.", "Tara V.", "2025-10-19"],
  ],
  "pine-ember": [
    [4, "Winter forest", "Pine and clove like a walk in the hills. Very seasonal for me.", "Karan B.", "2025-01-25"],
    [4, "Cosy evenings", "Warm amber base that feels like a fireplace. Lovely in the cold.", "Owen P.", "2025-11-29"],
  ],
  "amber-nights": [
    [5, "Date night winner", "Warm vanilla and amber with a soft incense trail. Very sensual.", "Isha T.", "2025-02-20"],
    [5, "Compliment magnet", "Three people asked about it at a wedding. Lasts the whole event.", "Mia S.", "2025-08-09"],
  ],
  "spice-bazaar": [
    [5, "Like a spice market", "Cardamom and cinnamon right away, settling into a sweet amber.", "Zoya H.", "2025-03-17"],
    [4, "Festive feeling", "Perfect for Diwali and Christmas. A bit too much for summer.", "Leo N.", "2025-10-28"],
  ],
  "vanilla-smoke": [
    [5, "Not a sugary vanilla", "The smoke keeps the vanilla grown-up. Beautiful on cold days.", "Sneha D.", "2025-01-08"],
    [4, "Cosy and warm", "Tonka and benzoin make it feel like a soft sweater.", "Ava R.", "2025-09-15"],
  ],
  "saffron-dream": [
    [5, "Dreamy indeed", "Saffron and honey over oud. Exotic without being overpowering.", "Nida K.", "2025-04-22"],
    [5, "Special occasions only", "I save it for big days. It makes me feel elegant.", "Chloe E.", "2025-12-12"],
  ],
  "patchouli-velvet": [
    [4, "Chocolatey patchouli", "Cocoa softens the patchouli nicely. Not hippie at all.", "Aditya M.", "2025-02-27"],
    [5, "Velvet is the right word", "Smooth, dark and comforting. My favourite autumn scent.", "Ruby L.", "2025-10-07"],
  ],
  "sea-salt-air": [
    [5, "Beach holiday mood", "Salty, breezy and clean. Instantly reminds me of Goa.", "Pooja B.", "2025-05-02"],
    [4, "Great for summer", "Fresh all day in the heat. Fades a bit faster than I hoped.", "Jack O.", "2025-07-29"],
  ],
  "morning-dew": [
    [4, "Light and fresh", "Cucumber and green leaves. Feels like stepping outside after rain.", "Simran J.", "2025-06-01"],
    [4, "Gym bag favourite", "Clean and not distracting. I keep the small bottle in my bag.", "Ella G.", "2025-09-30"],
  ],
  "cotton-linen": [
    [4, "Freshly washed shirt", "Exactly like clean laundry. Comforting and simple.", "Rahul T.", "2025-03-09"],
    [5, "Office safe", "Nobody can complain about this one. Clean, soft and elegant.", "Noah K.", "2025-11-14"],
  ],
  "rainforest": [
    [5, "Smells like monsoon", "That first-rain petrichor smell is captured perfectly.", "Aarav S.", "2025-07-07"],
    [4, "Green and unusual", "Fern and galbanum make it very different from typical fresh scents.", "Liam W.", "2025-10-24"],
  ],
  "green-tea-retreat": [
    [5, "Calm in a bottle", "Green tea and mint feel like a spa day. Very soothing.", "Divya R.", "2025-04-16"],
    [4, "Nice daily wear", "Light and pleasant for work. Wish it projected a little more.", "Ben A.", "2025-08-21"],
  ],
  "bergamot-sun": [
    [5, "Sunshine scent", "Bright bergamot and neroli. It lifts my mood every morning.", "Nisha P.", "2025-05-19"],
    [4, "Classic citrus", "Clean and versatile; the musk keeps it on the skin longer.", "Oscar D.", "2025-09-03"],
  ],
  "lemon-grove": [
    [4, "Zesty and bright", "Lemon and verbena that feel natural, not like a cleaner.", "Aisha F.", "2025-06-23"],
    [5, "Summer staple", "I spray it after a shower on hot days. So refreshing.", "Emily C.", "2025-07-31"],
  ],
  "grapefruit-zest": [
    [5, "Energising", "Pink grapefruit with rosemary. Wakes me up better than coffee.", "Yash M.", "2025-03-28"],
    [4, "Fresh and herbal", "The rosemary makes it unique. Fades after about five hours.", "Sophie N.", "2025-11-20"],
  ],
  "mandarin-splash": [
    [4, "Sweet citrus", "Juicy mandarin with a warm sandalwood base. Easy to wear.", "Kabir L.", "2025-02-08"],
    [5, "My summer pick", "Cardamom adds a nice twist. Lasts longer than most citrus scents.", "Henry J.", "2025-08-15"],
  ],
};

/** Reviews per product slug, with stable ids (rev-x-<slug>-<n>) so re-seeding is idempotent. */
export const extraReviews: Record<string, ReviewSeed[]> = Object.fromEntries(
  Object.entries(rows).map(([slug, list]) => [
    slug,
    list.map(([rating, title, body, authorName, date], i) => ({
      id: `rev-x-${slug}-${i + 1}`,
      rating,
      title,
      body,
      authorName,
      createdAt: new Date(`${date}T10:00:00.000Z`).toISOString(),
    })),
  ]),
);
