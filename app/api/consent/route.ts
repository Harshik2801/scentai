import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/auth";
import { CONSENT_COOKIE, CONSENT_MAX_AGE } from "@/lib/consent";
import { prisma } from "@/lib/prisma";
import { clientIp, consume, LIMITS, tooManyRequests } from "@/lib/rate-limit";
import { UUID_RE, VISITOR_COOKIE } from "@/lib/views";

const bodySchema = z.object({ choice: z.enum(["accepted", "declined"]) });

/**
 * POST /api/consent { choice: "accepted" | "declined" }: remember the visitor's cookie choice.
 *
 * "declined" also withdraws consent properly: the page views stored for this browser (by its
 * visitor cookie) and for the signed-in account are deleted, and the visitor cookie is removed.
 * Viewer offers come from those views, so they end too.
 * 400 invalid body, 429 too many requests.
 */
export async function POST(req: Request) {
  const limit = consume(`consent:ip:${clientIp(req.headers)}`, LIMITS.consentPerIp);
  if (!limit.ok) return tooManyRequests(limit.retryAfterSec);

  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Choose accept or decline." }, { status: 400 });
  const { choice } = parsed.data;

  const jar = await cookies();
  jar.set(CONSENT_COOKIE, choice, {
    // Readable by the page: it decides whether to show the banner and to track.
    httpOnly: false,
    sameSite: "lax",
    path: "/",
    maxAge: CONSENT_MAX_AGE,
    secure: process.env.NODE_ENV === "production",
  });

  let removedViews = 0;
  if (choice === "declined") {
    const visitorId = jar.get(VISITOR_COOKIE)?.value ?? "";
    const userId = (await auth())?.user?.id;
    const owners = [
      ...(UUID_RE.test(visitorId) ? [{ visitorId }] : []),
      ...(userId ? [{ userId }] : []),
    ];
    if (owners.length > 0) {
      removedViews = (await prisma.productView.deleteMany({ where: { OR: owners } })).count;
    }
    jar.delete(VISITOR_COOKIE);
  }
  return NextResponse.json({ choice, removedViews });
}
