import { randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { detectDevice, isBot } from "@/lib/devices";
import { getOffers } from "@/lib/offers";
import { prisma } from "@/lib/prisma";
import { consume, LIMITS, tooManyRequests } from "@/lib/rate-limit";
import {
  UUID_RE,
  VIEW_DEDUPE_MS,
  VISITOR_COOKIE,
  VISITOR_COOKIE_MAX_AGE,
} from "@/lib/views";

/**
 * POST /api/products/[slug]/view: record one page view of a perfume.
 *
 * Called by the browser after the product page loads (so link prefetching and crawlers do not
 * count). Stored: product, signed-in user (if any), an anonymous visitor id from a cookie and a
 * device class. Not stored: IP address or the User-Agent text.
 *
 * Returns { counted, offer, newOffer }: `offer` is the shopper's active viewer offer for this
 * perfume (signed-in only), `newOffer` is true when this very view unlocked it.
 * 404 unknown perfume, 429 too many views from one visitor.
 */
export async function POST(req: Request, ctx: { params: Promise<{ slug: string }> }) {
  const { slug } = await ctx.params;
  const userAgent = req.headers.get("user-agent");
  if (isBot(userAgent)) return NextResponse.json({ counted: false, offer: null, newOffer: false });

  const product = await prisma.product.findUnique({ where: { slug }, select: { id: true } });
  if (!product) return NextResponse.json({ error: "Perfume not found." }, { status: 404 });

  const session = await auth();
  const userId = session?.user?.id ?? null;

  const jar = await cookies();
  let visitorId = jar.get(VISITOR_COOKIE)?.value ?? "";
  if (!UUID_RE.test(visitorId)) {
    visitorId = randomUUID();
    jar.set(VISITOR_COOKIE, visitorId, {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: VISITOR_COOKIE_MAX_AGE,
      secure: process.env.NODE_ENV === "production",
    });
  }

  const limit = consume(`view:${visitorId}`, LIMITS.viewsPerVisitor);
  if (!limit.ok) return tooManyRequests(limit.retryAfterSec);

  const offerBefore = userId ? (await getOffers(userId, [product.id])).get(product.id) : undefined;

  const recent = await prisma.productView.findFirst({
    where: {
      productId: product.id,
      createdAt: { gte: new Date(Date.now() - VIEW_DEDUPE_MS) },
      OR: [{ visitorId }, ...(userId ? [{ userId }] : [])],
    },
    select: { id: true },
  });
  if (recent) {
    return NextResponse.json({ counted: false, offer: serialize(offerBefore), newOffer: false });
  }

  await prisma.productView.create({
    data: { productId: product.id, userId, visitorId, device: detectDevice(userAgent) },
  });

  const offer = userId ? (await getOffers(userId, [product.id])).get(product.id) : undefined;
  return NextResponse.json({ counted: true, offer: serialize(offer), newOffer: !offerBefore && !!offer });
}

function serialize(offer: { percent: number; expiresAt: Date } | undefined) {
  return offer ? { percent: offer.percent, expiresAt: offer.expiresAt.toISOString() } : null;
}
