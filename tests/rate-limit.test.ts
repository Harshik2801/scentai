import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/auth", () => ({ auth: vi.fn() }));

import bcrypt from "bcryptjs";
import { auth } from "@/auth";
import { POST as register } from "@/app/api/auth/register/route";
import { POST as placeOrder } from "@/app/api/orders/route";
import { POST as postReview } from "@/app/api/products/[slug]/reviews/route";
import { POST as postStoreReview } from "@/app/api/store-reviews/route";
import { attemptLogin } from "@/lib/credentials";
import { clientIp, consume, LIMITS, peek, resetAllRateLimits } from "@/lib/rate-limit";
import { safeCallbackUrl } from "@/lib/safe-redirect";
import { prisma } from "@/lib/prisma";

const PREFIX = "vitest-ratelimit-";
const PASSWORD = "correct-horse-1";
const mockedAuth = vi.mocked(auth as unknown as () => Promise<unknown>);
let user: { id: string; email: string };

const json = (url: string, body: unknown, headers: Record<string, string> = {}) =>
  new Request(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body),
  });

beforeAll(async () => {
  user = await prisma.user.create({
    data: {
      email: `${PREFIX}${Date.now()}@example.com`,
      passwordHash: await bcrypt.hash(PASSWORD, 10),
    },
    select: { id: true, email: true },
  });
});

beforeEach(() => {
  resetAllRateLimits();
  mockedAuth.mockResolvedValue({ user: { id: user.id, name: null, role: "CUSTOMER" } });
});

afterAll(async () => {
  await prisma.user.deleteMany({ where: { email: { startsWith: PREFIX } } });
  await prisma.$disconnect();
});

describe("rate limiter", () => {
  const policy = { limit: 3, windowMs: 1000 };

  it("allows `limit` requests per window, then blocks with a retry time", () => {
    const t = 1_000_000;
    expect(consume("k", policy, t)).toEqual({ ok: true, remaining: 2 });
    consume("k", policy, t);
    expect(consume("k", policy, t)).toEqual({ ok: true, remaining: 0 });
    expect(consume("k", policy, t + 400)).toEqual({ ok: false, retryAfterSec: 1 });
  });

  it("starts a new window after windowMs", () => {
    const t = 2_000_000;
    for (let i = 0; i < 3; i++) consume("w", policy, t);
    expect(consume("w", policy, t + 999).ok).toBe(false);
    expect(consume("w", policy, t + 1000).ok).toBe(true);
  });

  it("peek does not count, and keys are independent", () => {
    const t = 3_000_000;
    for (let i = 0; i < 5; i++) peek("p", policy, t);
    expect(consume("p", policy, t)).toEqual({ ok: true, remaining: 2 });
    for (let i = 0; i < 3; i++) consume("a", policy, t);
    expect(consume("a", policy, t).ok).toBe(false);
    expect(consume("b", policy, t).ok).toBe(true);
  });

  it("reads the client IP from x-forwarded-for, then x-real-ip", () => {
    expect(clientIp(new Headers({ "x-forwarded-for": "1.2.3.4, 10.0.0.1" }))).toBe("1.2.3.4");
    expect(clientIp(new Headers({ "x-real-ip": "5.6.7.8" }))).toBe("5.6.7.8");
    expect(clientIp(new Headers())).toBe("unknown");
  });
});

describe("login brute-force protection", () => {
  const max = LIMITS.loginFailuresPerEmail.limit;

  it(`locks an account after ${max} failed attempts, even for the right password`, async () => {
    for (let i = 0; i < max; i++) {
      expect((await attemptLogin(user.email, "wrong-password", "9.9.9.1")).status).toBe(
        "invalid",
      );
    }
    const locked = await attemptLogin(user.email, PASSWORD, "9.9.9.2");
    expect(locked.status).toBe("rate-limited");
  });

  it("does not count successful sign-ins, and a success clears earlier failures", async () => {
    for (let i = 0; i < max - 1; i++) await attemptLogin(user.email, "nope", "9.9.9.3");
    expect((await attemptLogin(user.email, PASSWORD, "9.9.9.3")).status).toBe("ok");
    for (let i = 0; i < max - 1; i++) await attemptLogin(user.email, "nope", "9.9.9.3");
    expect((await attemptLogin(user.email, PASSWORD, "9.9.9.3")).status).toBe("ok");
  });

  it("limits failures per IP across many different emails", async () => {
    const ip = "9.9.9.4";
    for (let i = 0; i < LIMITS.loginFailuresPerIp.limit; i++) {
      await attemptLogin(`${PREFIX}nobody-${i}@example.com`, "x", ip);
    }
    expect((await attemptLogin(user.email, PASSWORD, ip)).status).toBe("rate-limited");
    // Another client is not affected.
    expect((await attemptLogin(user.email, PASSWORD, "9.9.9.5")).status).toBe("ok");
  });
});

describe("API routes answer 429 with Retry-After", () => {
  it("register: per client IP", async () => {
    const headers = { "x-forwarded-for": "7.7.7.7" };
    // Invalid bodies (400) still count, so no accounts are created here.
    for (let i = 0; i < LIMITS.registerPerIp.limit; i++) {
      const res = await register(json("http://localhost/api/auth/register", {}, headers));
      expect(res.status).toBe(400);
    }
    const res = await register(json("http://localhost/api/auth/register", {}, headers));
    expect(res.status).toBe(429);
    expect(Number(res.headers.get("Retry-After"))).toBeGreaterThan(0);
    expect((await res.json()).error).toMatch(/Too many requests/);
    // A different IP can still register (gets 400 for the empty body, not 429).
    const other = await register(
      json("http://localhost/api/auth/register", {}, { "x-forwarded-for": "7.7.7.8" }),
    );
    expect(other.status).toBe(400);
  });

  it("checkout: per user", async () => {
    for (let i = 0; i < LIMITS.checkoutPerUser.limit; i++) {
      expect((await placeOrder(json("http://localhost/api/orders", {}))).status).toBe(400);
    }
    const res = await placeOrder(json("http://localhost/api/orders", {}));
    expect(res.status).toBe(429);
    expect(res.headers.get("Retry-After")).toBeTruthy();
  });

  it("reviews: one budget per user for perfume and store reviews", async () => {
    const half = LIMITS.reviewsPerUser.limit / 2;
    for (let i = 0; i < half; i++) {
      const res = await postReview(json("http://localhost/api/products/x/reviews", {}), {
        params: Promise.resolve({ slug: "x" }),
      });
      expect(res.status).toBe(400);
      expect((await postStoreReview(json("http://localhost/api/store-reviews", {}))).status).toBe(
        400,
      );
    }
    expect((await postStoreReview(json("http://localhost/api/store-reviews", {}))).status).toBe(
      429,
    );
  });

  it("guests get 401 before any counter is touched", async () => {
    mockedAuth.mockResolvedValue(null);
    for (let i = 0; i < 15; i++) {
      expect((await placeOrder(json("http://localhost/api/orders", {}))).status).toBe(401);
    }
  });
});

describe("safeCallbackUrl (open redirect fix)", () => {
  const origin = "http://localhost:3000";

  it("keeps same-site paths, including query and hash", () => {
    expect(safeCallbackUrl("/checkout", origin)).toBe("/checkout");
    expect(safeCallbackUrl("/orders/abc?placed=1#top", origin)).toBe("/orders/abc?placed=1#top");
  });

  it("reduces absolute URLs on our own origin to a path (the /admin gate sends these)", () => {
    expect(safeCallbackUrl("http://localhost:3000/admin", origin)).toBe("/admin");
  });

  it("rejects other sites and tricks, falling back to /", () => {
    for (const bad of [
      "https://evil.example/login",
      "//evil.example",
      "/\\evil.example",
      "javascript:alert(1)",
      "http://localhost:3001/",
      "",
      null,
      undefined,
    ]) {
      expect(safeCallbackUrl(bad, origin)).toBe("/");
    }
  });
});
