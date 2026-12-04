import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { consume, LIMITS, tooManyRequests } from "@/lib/rate-limit";
import { AdminError } from "@/lib/admin/errors";

/**
 * Authorization for every /api/admin/* route handler.
 *
 * The proxy only protects /admin pages, so each API route must check for itself.
 * The role is read from the database, not only from the session: the JWT keeps the role
 * from sign-in time, so a demoted or deleted admin would otherwise keep access until the
 * token expires.
 *
 * Usage:
 *   const gate = await requireAdmin();
 *   if (!gate.ok) return gate.response;
 */
export type AdminGate =
  | { ok: true; userId: string }
  | { ok: false; response: NextResponse };

export async function requireAdmin(): Promise<AdminGate> {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) {
    return {
      ok: false,
      response: NextResponse.json({ error: "Please sign in." }, { status: 401 }),
    };
  }

  const user = await prisma.user.findUnique({ where: { id: userId }, select: { role: true } });
  if (session.user.role !== "ADMIN" || user?.role !== "ADMIN") {
    return {
      ok: false,
      response: NextResponse.json({ error: "Admins only." }, { status: 403 }),
    };
  }

  const limit = consume(`admin:user:${userId}`, LIMITS.adminWritesPerUser);
  if (!limit.ok) return { ok: false, response: tooManyRequests(limit.retryAfterSec) };

  return { ok: true, userId };
}

/** First zod issue as a 400 response. */
export function badRequest(issues: { message: string }[], fallback = "Invalid input.") {
  return NextResponse.json({ error: issues[0]?.message ?? fallback }, { status: 400 });
}

/** AdminError becomes its own status; anything else is logged and answered with 500. */
export function adminErrorResponse(err: unknown, label: string) {
  if (err instanceof AdminError) {
    return NextResponse.json({ error: err.message }, { status: err.status });
  }
  console.error(`[admin] ${label} failed:`, (err as Error).message);
  return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500 });
}

/** Parse a JSON body; null when it is not valid JSON. */
export async function readJson(req: Request): Promise<unknown> {
  return req.json().catch(() => null);
}
