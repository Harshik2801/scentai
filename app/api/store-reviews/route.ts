import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { auth } from "@/auth";
import { createStoreReview, getStoreReviewEligibility } from "@/lib/store-reviews";
import { reviewSchema } from "@/lib/validation";
import { consume, LIMITS, tooManyRequests } from "@/lib/rate-limit";

/**
 * POST /api/store-reviews: rate the shop's service (not a perfume).
 *
 * 401 not signed in, 400 invalid body, 403 no purchased order yet,
 * 409 already reviewed the store, 429 too many reviews, 500 database error.
 */
export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Please sign in to write a review." }, { status: 401 });
  }

  // One budget shared by perfume and store reviews.
  const limit = consume(`reviews:user:${session.user.id}`, LIMITS.reviewsPerUser);
  if (!limit.ok) return tooManyRequests(limit.retryAfterSec);

  const parsed = reviewSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid review." },
      { status: 400 },
    );
  }

  try {
    const eligibility = await getStoreReviewEligibility(session.user.id);
    if (eligibility.status === "not-purchased") {
      return NextResponse.json(
        { error: "You can review our service after your first order." },
        { status: 403 },
      );
    }
    if (eligibility.status === "already-reviewed") {
      return NextResponse.json(
        { error: "You have already reviewed our store." },
        { status: 409 },
      );
    }

    const review = await createStoreReview(
      { id: session.user.id, name: session.user.name ?? null },
      parsed.data,
    );
    return NextResponse.json({ review: { id: review.id } }, { status: 201 });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      return NextResponse.json(
        { error: "You have already reviewed our store." },
        { status: 409 },
      );
    }
    console.error("[store-reviews] create failed:", (err as Error).message);
    return NextResponse.json(
      { error: "Could not save the review. Please try again." },
      { status: 500 },
    );
  }
}
