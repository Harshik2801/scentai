import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { hashPassword } from "@/lib/password";
import { registerSchema } from "@/lib/validation";
import { clientIp, consume, LIMITS, tooManyRequests } from "@/lib/rate-limit";

/**
 * POST /api/auth/register: create a new customer account.
 *
 * 400 invalid input, 409 email already registered, 429 too many attempts,
 * 500 server/database error.
 */
export async function POST(req: Request) {
  const limit = consume(`register:ip:${clientIp(req.headers)}`, LIMITS.registerPerIp);
  if (!limit.ok) return tooManyRequests(limit.retryAfterSec);

  const json = await req.json().catch(() => null);
  const parsed = registerSchema.safeParse(json);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    return NextResponse.json(
      { error: first?.message ?? "Invalid input." },
      { status: 400 },
    );
  }
  const { name, email, password } = parsed.data;

  try {
    const user = await prisma.user.create({
      data: { name: name || null, email, passwordHash: await hashPassword(password) },
    });
    return NextResponse.json({ id: user.id, email: user.email });
  } catch (err) {
    // The unique index on email is the real guard against duplicates. Checking
    // first and inserting later would race when two requests arrive together.
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      return NextResponse.json(
        { error: "An account with that email already exists." },
        { status: 409 },
      );
    }
    console.error("[register] failed:", (err as Error).message);
    return NextResponse.json(
      { error: "Could not create the account. Please try again." },
      { status: 500 },
    );
  }
}
