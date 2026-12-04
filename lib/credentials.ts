import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { clearLimit, consume, LIMITS, peek } from "@/lib/rate-limit";

/**
 * Checks an email and password against the database.
 * Kept separate from auth.ts so it can be unit tested without NextAuth.
 * Returns the user fields NextAuth needs, or null for any failure
 * (unknown email, wrong password, database unavailable).
 */
export async function verifyCredentials(email?: string, password?: string) {
  const normalized = email?.toLowerCase().trim();
  if (!normalized || !password) return null;

  try {
    const user = await prisma.user.findUnique({ where: { email: normalized } });
    if (!user || !user.passwordHash) return null;
    const ok = await bcrypt.compare(password, user.passwordHash);
    if (!ok) return null;
    return {
      id: user.id,
      email: user.email,
      name: user.name ?? undefined,
      role: user.role as string,
    };
  } catch (err) {
    console.warn("[auth] credential check failed:", (err as Error).message);
    return null;
  }
}

export type LoginAttempt =
  | { status: "ok"; user: NonNullable<Awaited<ReturnType<typeof verifyCredentials>>> }
  | { status: "invalid" }
  | { status: "rate-limited"; retryAfterSec: number };

/**
 * verifyCredentials plus brute-force protection. Only FAILED attempts are counted, per
 * email (protects one account) and per client IP (slows down trying many accounts).
 * While either limit is reached the password is not even checked. A successful sign-in
 * clears the per-email counter.
 */
export async function attemptLogin(
  email: string | undefined,
  password: string | undefined,
  ip: string,
): Promise<LoginAttempt> {
  const normalized = email?.toLowerCase().trim() ?? "";
  const emailKey = `login:email:${normalized}`;
  const ipKey = `login:ip:${ip}`;

  for (const [key, policy] of [
    [emailKey, LIMITS.loginFailuresPerEmail],
    [ipKey, LIMITS.loginFailuresPerIp],
  ] as const) {
    const state = peek(key, policy);
    if (!state.ok) return { status: "rate-limited", retryAfterSec: state.retryAfterSec };
  }

  const user = await verifyCredentials(email, password);
  if (!user) {
    consume(emailKey, LIMITS.loginFailuresPerEmail);
    consume(ipKey, LIMITS.loginFailuresPerIp);
    return { status: "invalid" };
  }
  clearLimit(emailKey);
  return { status: "ok", user };
}
