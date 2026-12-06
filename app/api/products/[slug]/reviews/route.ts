import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { createReview, getReviewEligibility } from "@/lib/reviews";
import { refreshSentimentInBackground } from "@/lib/sentiment-refresh";
import { reviewSchema } from "@/lib/validation";
import { consume, LIMITS, tooManyRequests } from "@/lib/rate-limit";

/**
 * POST /api/products/[slug]/reviews: add the signed-in user's review.
 *
 * 401 not signed in, 400 invalid body, 404 unknown product,
 * 403 the user has not bought the product, 409 already reviewed, 429 too many reviews,
 * 500 database error.
 * The author comes from the session, never from the request body.
 */
export async function POST(
  req: Request,
  { params }: { params: Promise<{ slug: string }> },
) {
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

  const { slug } = await params;
  try {
    const product = await prisma.product.findUnique({ where: { slug }, select: { id: true } });
    if (!product) {
      return NextResponse.json({ error: "Product not found." }, { status: 404 });
    }

    const eligibility = await getReviewEligibility(session.user.id, product.id);
    if (eligibility.status === "not-purchased") {
      return NextResponse.json(
        { error: "Only customers who bought this perfume can review it." },
        { status: 403 },
      );
    }
    if (eligibility.status === "already-reviewed") {
      return NextResponse.json(
        { error: "You have already reviewed this perfume." },
        { status: 409 },
      );
    }

    const review = await createReview(
      { id: session.user.id, name: session.user.name ?? null },
      product.id,
      parsed.data,
    );
    // The AI summary on the product page is re-made from the new review set, after we respond.
    refreshSentimentInBackground(product.id);
    return NextResponse.json({ review: { id: review.id } }, { status: 201 });
  } catch (err) {
    // The unique index is the real guard: two simultaneous submits both pass the check above.
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      return NextResponse.json(
        { error: "You have already reviewed this perfume." },
        { status: 409 },
      );
    }
    console.error("[reviews] create failed:", (err as Error).message);
    return NextResponse.json(
      { error: "Could not save the review. Please try again." },
      { status: 500 },
    );
  }
}
