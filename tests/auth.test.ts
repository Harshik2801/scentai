import { afterAll, beforeEach, describe, expect, it } from "vitest";
import bcrypt from "bcryptjs";
import { POST as register } from "@/app/api/auth/register/route";
import { authConfig } from "@/auth.config";
import { verifyCredentials } from "@/lib/credentials";
import { prisma } from "@/lib/prisma";
import { resetAllRateLimits } from "@/lib/rate-limit";

const PREFIX = "vitest-";
const uniqueEmail = () => `${PREFIX}${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`;

function post(body: unknown) {
  return register(
    new Request("http://localhost/api/auth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );
}

// These tests register many accounts; rate limits are tested in rate-limit.test.ts.
beforeEach(() => resetAllRateLimits());

afterAll(async () => {
  await prisma.user.deleteMany({ where: { email: { startsWith: PREFIX } } });
  await prisma.$disconnect();
});

describe("registration", () => {
  it("creates a customer and stores only a bcrypt hash", async () => {
    const email = uniqueEmail();
    const res = await post({ name: "Test User", email, password: "correct-horse" });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ email });

    const row = await prisma.user.findUnique({ where: { email } });
    expect(row?.role).toBe("CUSTOMER");
    expect(row?.passwordHash).not.toBe("correct-horse");
    expect(row?.passwordHash.startsWith("$2")).toBe(true);
    expect(await bcrypt.compare("correct-horse", row!.passwordHash)).toBe(true);
  });

  it("normalises the email (trim and lowercase)", async () => {
    const base = uniqueEmail();
    const res = await post({ email: `  ${base.toUpperCase()}  `, password: "correct-horse" });
    expect(res.status).toBe(200);
    expect(await prisma.user.findUnique({ where: { email: base } })).not.toBeNull();
  });

  it("rejects a duplicate email with 409", async () => {
    const email = uniqueEmail();
    expect((await post({ email, password: "correct-horse" })).status).toBe(200);
    expect((await post({ email, password: "another-pass1" })).status).toBe(409);
  });

  it("handles simultaneous duplicate requests: exactly one wins, the rest get 409", async () => {
    const email = uniqueEmail();
    const results = await Promise.all(
      Array.from({ length: 5 }, () => post({ email, password: "correct-horse" })),
    );
    const codes = results.map((r) => r.status).sort();
    expect(codes.filter((c) => c === 200)).toHaveLength(1);
    expect(codes.filter((c) => c === 409)).toHaveLength(4);
  });

  it("rejects invalid input with 400", async () => {
    expect((await post({ email: "not-an-email", password: "correct-horse" })).status).toBe(400);
    expect((await post({ email: uniqueEmail(), password: "short" })).status).toBe(400);
    expect((await post({ email: uniqueEmail() })).status).toBe(400);
    expect((await post("this is not json")).status).toBe(400);
  });
});

describe("login: register -> login -> session", () => {
  it("a new user can log in, and the session carries id and role", async () => {
    const email = uniqueEmail();
    await post({ name: "Flow User", email, password: "correct-horse" });

    // 1. login: the credentials check used by the Auth.js provider
    const user = await verifyCredentials(email, "correct-horse");
    expect(user).toMatchObject({ email, role: "CUSTOMER" });

    // 2. token and session callbacks shape what the app sees
    const { jwt, session } = authConfig.callbacks!;
    const token = await jwt!({ token: {}, user } as never);
    expect(token).toMatchObject({ id: user!.id, role: "CUSTOMER" });
    const s = await session!({ session: { user: {} }, token } as never);
    expect((s as { user: { id: string; role: string } }).user).toMatchObject({
      id: user!.id,
      role: "CUSTOMER",
    });
  });

  it("rejects a wrong password, an unknown email and empty input", async () => {
    const email = uniqueEmail();
    await post({ email, password: "correct-horse" });
    expect(await verifyCredentials(email, "wrong-password")).toBeNull();
    expect(await verifyCredentials("nobody@example.com", "correct-horse")).toBeNull();
    expect(await verifyCredentials("", "")).toBeNull();
    expect(await verifyCredentials(undefined, undefined)).toBeNull();
  });

  it("the seeded admin can log in with the ADMIN role", async () => {
    const admin = await verifyCredentials(
      process.env.ADMIN_SEED_EMAIL ?? "admin@scentai.test",
      process.env.ADMIN_SEED_PASSWORD ?? "admin12345",
    );
    expect(admin?.role).toBe("ADMIN");
  });
});

describe("admin route protection (proxy authorized callback)", () => {
  const authorized = authConfig.callbacks!.authorized!;
  const run = (path: string, role?: string) =>
    authorized({
      auth: role ? { user: { role } } : null,
      request: { nextUrl: new URL(`http://localhost${path}`) },
    } as never);

  it("allows an ADMIN into /admin and its sub-routes", async () => {
    expect(await run("/admin", "ADMIN")).toBe(true);
    expect(await run("/admin/products/new", "ADMIN")).toBe(true);
  });

  it("blocks customers and anonymous visitors from /admin", async () => {
    expect(await run("/admin", "CUSTOMER")).toBe(false);
    expect(await run("/admin/orders", "CUSTOMER")).toBe(false);
    expect(await run("/admin")).toBe(false);
  });

  it("does not gate public pages", async () => {
    expect(await run("/")).toBe(true);
    expect(await run("/category/woody")).toBe(true);
  });
});
