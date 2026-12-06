import { NextResponse } from "next/server";

/**
 * In-memory fixed-window rate limiter.
 *
 * Good enough for one Node.js process (local development, a single server). With several
 * instances or serverless functions each would keep its own counters, so production setups
 * use a shared store such as Redis (e.g. Upstash Ratelimit) instead.
 *
 * Keys combine a purpose and an identity, e.g. "checkout:user:<id>" or "register:ip:<ip>".
 */

export type Policy = { limit: number; windowMs: number };
export type LimitResult = { ok: true; remaining: number } | { ok: false; retryAfterSec: number };

const MINUTE = 60_000;

/** All limits in one place. */
export const LIMITS = {
  /** Failed sign-ins per account; stops guessing one user's password. */
  loginFailuresPerEmail: { limit: 5, windowMs: 15 * MINUTE },
  /** Failed sign-ins per client; slows down trying many accounts from one place. */
  loginFailuresPerIp: { limit: 20, windowMs: 15 * MINUTE },
  registerPerIp: { limit: 5, windowMs: 60 * MINUTE },
  checkoutPerUser: { limit: 10, windowMs: 10 * MINUTE },
  reviewsPerUser: { limit: 10, windowMs: 60 * MINUTE },
  /** Admin create/update/delete calls; generous, mainly a brake on a stolen session or a script. */
  adminWritesPerUser: { limit: 300, windowMs: 10 * MINUTE },
  /** AI description calls cost money (vision model), so they get their own, tighter limit. */
  aiGenerationsPerUser: { limit: 20, windowMs: 10 * MINUTE },
  /** Review analysis uses the cheap text model, and "Analyze all" makes one call per perfume. */
  aiSentimentPerUser: { limit: 60, windowMs: 10 * MINUTE },
  /** Page views recorded per visitor; stops one script from inflating the demand signal. */
  viewsPerVisitor: { limit: 60, windowMs: 10 * MINUTE },
  /** Pricing model retraining is CPU heavy. */
  pricingRetrainPerUser: { limit: 5, windowMs: 10 * MINUTE },
  /** A customer cancelling their own orders. */
  orderCancelPerUser: { limit: 20, windowMs: 10 * MINUTE },
  /** Chatbot questions each call the embedding and chat models, so they are limited per visitor. */
  chatbotPerIp: { limit: 30, windowMs: 10 * MINUTE },
  /** Rebuilding the chatbot index re-embeds every product, FAQ and policy section. */
  chatbotReindexPerUser: { limit: 5, windowMs: 10 * MINUTE },
  /** Saving or withdrawing the cookie choice (it can delete stored views). */
  consentPerIp: { limit: 30, windowMs: 10 * MINUTE },
} satisfies Record<string, Policy>;

type Bucket = { count: number; resetAt: number };

// Survive dev hot reloads (same idea as the Prisma client singleton).
const store = globalThis as unknown as { __rateLimitBuckets?: Map<string, Bucket> };
const buckets = (store.__rateLimitBuckets ??= new Map<string, Bucket>());

function current(key: string, policy: Policy, now: number): Bucket {
  const b = buckets.get(key);
  if (b && b.resetAt > now) return b;
  // Occasionally drop expired buckets so the map cannot grow without bound.
  if (buckets.size > 10_000) {
    for (const [k, v] of buckets) if (v.resetAt <= now) buckets.delete(k);
  }
  const fresh = { count: 0, resetAt: now + policy.windowMs };
  buckets.set(key, fresh);
  return fresh;
}

const blocked = (b: Bucket, now: number): LimitResult => ({
  ok: false,
  retryAfterSec: Math.max(1, Math.ceil((b.resetAt - now) / 1000)),
});

/** Count one request and say whether it is allowed. */
export function consume(key: string, policy: Policy, now = Date.now()): LimitResult {
  const b = current(key, policy, now);
  if (b.count >= policy.limit) return blocked(b, now);
  b.count++;
  return { ok: true, remaining: policy.limit - b.count };
}

/** Check without counting (used for login, where only failures are counted). */
export function peek(key: string, policy: Policy, now = Date.now()): LimitResult {
  const b = current(key, policy, now);
  return b.count >= policy.limit ? blocked(b, now) : { ok: true, remaining: policy.limit - b.count };
}

export function clearLimit(key: string) {
  buckets.delete(key);
}

/** Tests only: forget every counter. */
export function resetAllRateLimits() {
  buckets.clear();
}

/**
 * Best-effort client IP. Next.js fills x-forwarded-for from the socket when the header is
 * missing, but keeps a value the client sent. Without a trusted proxy that overwrites it,
 * an attacker can change it, so IP keys are a second line; per-account keys matter most.
 */
export function clientIp(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || headers.get("x-real-ip")?.trim() || "unknown";
}

/** Standard 429 response with a Retry-After header. */
export function tooManyRequests(retryAfterSec: number, message?: string) {
  const minutes = Math.ceil(retryAfterSec / 60);
  return NextResponse.json(
    {
      error:
        message ??
        `Too many requests. Please try again in ${minutes} minute${minutes === 1 ? "" : "s"}.`,
    },
    { status: 429, headers: { "Retry-After": String(retryAfterSec) } },
  );
}
