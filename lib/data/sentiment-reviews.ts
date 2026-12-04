import type { ReviewSeed } from "./catalog";

/**
 * More written reviews with a deliberate mix of praise and complaints (college project sample
 * data) so the AI review analysis (Task 7) has something to find: every perfume gets
 * 4 to 5 extra reviews, and each one has recurring complaints about longevity, price,
 * bottle size or strength. Merged into the catalog in lib/data/catalog.ts, so they reach the
 * seeded database (prisma/seed.ts upserts them by id).
 *
 * Deterministic: the same perfume always gets the same reviews, and ids never change.
 * Product.rating is left as authored in the catalog.
 */
type Template = [rating: number, title: string, body: string];

const PRAISE: Template[] = [
  [5, "Compliment magnet", "People ask what I am wearing every time. {name} sits beautifully on my skin."],
  [5, "Worth it", "{name} smells expensive and gets better as the day goes on. I am on my second bottle."],
  [4, "Really lovely", "A polished, balanced scent. {name} feels special without being loud."],
  [5, "My signature", "I have tried many perfumes and keep coming back to {name}. Elegant and easy to wear."],
  [4, "Great gift", "Bought {name} for my sister and she loves it. The packaging felt premium too."],
  [5, "Beautiful opening", "The first spray of {name} is gorgeous and the dry-down is soft and warm."],
];

const LONGEVITY: Template[] = [
  [2, "Fades too fast", "Lovely opening but {name} was gone within two hours on me. I had to reapply before lunch."],
  [3, "Weak staying power", "The scent is pretty, but it does not last. By the afternoon I could barely smell {name}."],
  [2, "Disappears quickly", "I wanted to love {name}, yet the longevity is poor. Even four sprays vanished in an hour."],
];

const PRICE: Template[] = [
  [3, "Nice but pricey", "{name} is pleasant, but at this price I expected more. I would wait for a sale."],
  [2, "Too expensive for what it is", "Good scent, not a luxury one. The price of {name} feels too high for the quality."],
  [3, "Overpriced", "I like {name}, but similar perfumes cost much less. Not great value for money."],
];

const SIZE: Template[] = [
  [3, "Bottle feels small", "The bottle of {name} looks tiny for the price and the sprayer wastes product. I wish a bigger size existed."],
  [3, "Wish it came larger", "I use {name} daily and the 50 ml size runs out quickly. A larger bottle would be better."],
  [2, "Small bottle, high price", "Love the scent, but the bottle size of {name} is disappointing when I paid this much."],
];

const STRENGTH: Template[] = [
  [3, "A bit overpowering", "{name} is strong and sweet. Two sprays are enough and it can feel heavy in warm weather."],
  [2, "Too strong for me", "The projection of {name} is huge. My colleagues complained, so I only wear it at home."],
  [3, "Too sweet", "The opening of {name} is sugary. It calms down after an hour, but I prefer something lighter."],
];

const MIXED: Template[] = [
  [3, "Good, not great", "{name} smells nice and the notes are well blended. It is simply not memorable enough for me."],
  [4, "Pretty but safe", "A pleasant, crowd-friendly scent. {name} lasts about five hours, which is fine but not amazing."],
  [3, "Mixed feelings", "I like the heart of {name} but the base is a bit flat. Decent, though I will not rebuy."],
  [3, "Okay for the price", "Smells good, packaging is nice, but the performance of {name} is only average."],
];

const FLAWS = [LONGEVITY, PRICE, SIZE, STRENGTH];

const AUTHORS = [
  "Aisha K.", "Daniel R.", "Mei L.", "Tomas B.", "Fatima S.", "Jonas P.", "Nadia H.", "Oscar V.",
  "Leila M.", "Ben T.", "Isabel G.", "Rahul D.", "Chloe A.", "Marcus W.", "Yuki N.", "Zara F.",
  "Hugo C.", "Sana Q.", "Pablo E.", "Ines J.", "Kofi A.", "Elena Z.", "Noah L.", "Amira B.",
];

const pick = <T,>(list: T[], n: number) => list[n % list.length];

/** Extra reviews for the product at `index` in the catalog (stable ids: rev-<slug>-s1...). */
export function sentimentReviewsFor(index: number, slug: string, name: string): ReviewSeed[] {
  const templates: Template[] = [
    pick(PRAISE, index),
    pick(PRAISE, index + 3),
    pick(pick(FLAWS, index), index + 1),
    pick(MIXED, index),
  ];
  // Every third perfume has a second recurring complaint, so the issue list is not uniform.
  if (index % 3 === 0) templates.push(pick(pick(FLAWS, index + 1), index));
  // Every fourth perfume has a third kind of praise-heavy review, to vary the proportions.
  if (index % 4 === 1) templates.push(pick(PRAISE, index + 5));

  return templates.map(([rating, title, body], i) => {
    // January to October only, so a seeded review is never newer than a review posted today.
    const month = ((index * 3 + i * 2) % 10) + 1;
    const day = ((index * 5 + i * 7) % 27) + 1;
    return {
      id: `rev-${slug}-s${i + 1}`,
      rating,
      title,
      body: body.replaceAll("{name}", name),
      authorName: pick(AUTHORS, index * 5 + i * 3),
      createdAt: `2026-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`,
    };
  });
}
