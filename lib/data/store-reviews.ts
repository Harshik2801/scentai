/**
 * Sample store (service) reviews. Seeded into the StoreReview table by prisma/seed.ts and
 * used as the fallback when the database is unreachable, so the footer is never empty.
 * Fixed ids keep the seed idempotent.
 */
export type StoreReviewSeed = {
  id: string;
  authorName: string;
  rating: number;
  title: string;
  body: string;
  createdAt: string;
};

export const storeReviews: StoreReviewSeed[] = [
  {
    id: "store-review-seed-1",
    authorName: "Priya S.",
    rating: 5,
    title: "Arrived in two days, beautifully packed",
    body: "The bottle came wrapped in tissue inside a sturdy box. Delivery was faster than promised.",
    createdAt: "2026-11-24T10:00:00.000Z",
  },
  {
    id: "store-review-seed-2",
    authorName: "Daniel K.",
    rating: 5,
    title: "Helpful support",
    body: "I asked which oud would suit summer evenings and got a thoughtful answer within an hour.",
    createdAt: "2026-11-20T15:30:00.000Z",
  },
  {
    id: "store-review-seed-3",
    authorName: "Aisha M.",
    rating: 4,
    title: "Smooth checkout, genuine products",
    body: "Ordering was quick and the perfume is clearly authentic. Would love gift wrapping as an option.",
    createdAt: "2026-11-15T09:15:00.000Z",
  },
  {
    id: "store-review-seed-4",
    authorName: "Rahul V.",
    rating: 5,
    title: "My go-to perfume shop now",
    body: "Clear descriptions of the notes made it easy to choose without smelling it first. No regrets.",
    createdAt: "2026-11-08T18:45:00.000Z",
  },
  {
    id: "store-review-seed-5",
    authorName: "Emma L.",
    rating: 4,
    title: "Good service overall",
    body: "One item was delayed, but they emailed me before I even had to ask. Appreciated the honesty.",
    createdAt: "2026-11-02T12:00:00.000Z",
  },
  {
    id: "store-review-seed-6",
    authorName: "Sneha R.",
    rating: 5,
    title: "Easy returns",
    body: "I picked the wrong size and the exchange was sorted in a single email. No hassle at all.",
    createdAt: "2026-10-27T11:20:00.000Z",
  },
  {
    id: "store-review-seed-7",
    authorName: "Marcus T.",
    rating: 5,
    title: "Free samples were a nice touch",
    body: "Two sample vials came with my order. I liked one so much I ordered the full bottle.",
    createdAt: "2026-10-19T16:05:00.000Z",
  },
  {
    id: "store-review-seed-8",
    authorName: "Fatima Z.",
    rating: 4,
    title: "Great prices",
    body: "Cheaper than the mall for the same perfume. Delivery took four days to my town.",
    createdAt: "2026-10-11T08:40:00.000Z",
  },
  {
    id: "store-review-seed-9",
    authorName: "Arnav S.",
    rating: 5,
    title: "Perfect gift order",
    body: "Ordered for my sister's birthday and it arrived on time with a neat box. She loved it.",
    createdAt: "2026-10-03T19:10:00.000Z",
  },
  {
    id: "store-review-seed-10",
    authorName: "Julia P.",
    rating: 4,
    title: "Website is easy to use",
    body: "Filtering by fragrance family helped me find something new. Checkout took a minute.",
    createdAt: "2026-09-24T13:30:00.000Z",
  },
  {
    id: "store-review-seed-11",
    authorName: "Harsh V.",
    rating: 3,
    title: "Good product, slow courier",
    body: "The perfume is great, but the courier took a week. Support kept me updated though.",
    createdAt: "2026-09-15T10:00:00.000Z",
  },
  {
    id: "store-review-seed-12",
    authorName: "Lina M.",
    rating: 5,
    title: "Trustworthy shop",
    body: "Third order now and every bottle has been sealed and authentic. Highly recommended.",
    createdAt: "2026-09-06T17:45:00.000Z",
  },
];
