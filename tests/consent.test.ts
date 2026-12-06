import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/auth", () => ({ auth: vi.fn() }));

// next/headers cookies() only works inside a real request, so give the routes a small fake jar.
const jar = new Map<string, string>();
const setCalls: { name: string; value: string; options: Record<string, unknown> }[] = [];
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name) } : undefined),
    set: (name: string, value: string, options: Record<string, unknown>) => {
      jar.set(name, value);
      setCalls.push({ name, value, options });
    },
    delete: (name: string) => {
      jar.delete(name);
    },
  }),
}));

import { auth } from "@/auth";
import { POST as consentRoute } from "@/app/api/consent/route";
import { POST as viewRoute } from "@/app/api/products/[slug]/view/route";
import { CONSENT_COOKIE, consentFromCookieString, parseConsent } from "@/lib/consent";
import { LIMITS, resetAllRateLimits } from "@/lib/rate-limit";
import { VISITOR_COOKIE } from "@/lib/views";
import { prisma } from "@/lib/prisma";

const PREFIX = "vitest-consent-";
const stamp = Date.now();
const mockedAuth = vi.mocked(auth as unknown as () => Promise<unknown>);
const DESKTOP = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0 Safari/537.36";
const VISITOR = "22222222-2222-4222-8222-222222222222";
let user: { id: string };
let product: { id: string; slug: string };

const as = (u: { id: string } | null) =>
  mockedAuth.mockResolvedValue(u ? { user: { id: u.id, name: "T", role: "CUSTOMER" } } : null);

const choose = (body: unknown) =>
  consentRoute(
    new Request("http://localhost/api/consent", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-forwarded-for": "203.0.113.9" },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );
const view = () =>
  viewRoute(new Request("http://localhost/x", { method: "POST", headers: { "user-agent": DESKTOP } }), {
    params: Promise.resolve({ slug: product.slug }),
  });
const viewCount = (where: object = {}) => prisma.productView.count({ where: { productId: product.id, ...where } });

beforeAll(async () => {
  user = await prisma.user.create({
    data: { email: `${PREFIX}user-${stamp}@example.com`, passwordHash: "x" },
    select: { id: true },
  });
  const category = await prisma.category.findFirstOrThrow();
  product = await prisma.product.create({
    data: {
      slug: `${PREFIX}p-${stamp}`,
      name: "Consent Perfume",
      brand: "Test House",
      description: "Created by the consent tests.",
      notes: ["Rose"],
      sizeMl: 50,
      priceCents: 9_900,
      costCents: 3_000,
      stock: 1,
      genderOption: { connect: { slug: "unisex" } },
      category: { connect: { id: category.id } },
    },
    select: { id: true, slug: true },
  });
});
beforeEach(async () => {
  resetAllRateLimits();
  jar.clear();
  setCalls.length = 0;
  as(null);
  await prisma.productView.deleteMany({ where: { productId: product.id } });
});
afterAll(async () => {
  await prisma.product.deleteMany({ where: { slug: { startsWith: PREFIX } } });
  await prisma.user.deleteMany({ where: { email: { startsWith: PREFIX } } });
  await prisma.$disconnect();
});

describe("consent cookie helpers", () => {
  it("only accepts the two valid values", () => {
    expect(parseConsent("accepted")).toBe("accepted");
    expect(parseConsent("declined")).toBe("declined");
    for (const bad of ["", "yes", "ACCEPTED", null, undefined]) expect(parseConsent(bad)).toBeNull();
  });
  it("reads the choice out of a document.cookie string", () => {
    expect(consentFromCookieString(`a=1; ${CONSENT_COOKIE}=accepted; b=2`)).toBe("accepted");
    expect(consentFromCookieString(`${CONSENT_COOKIE}=declined`)).toBe("declined");
    expect(consentFromCookieString("a=1; b=2")).toBeNull();
    expect(consentFromCookieString(`x${CONSENT_COOKIE}=accepted`)).toBeNull();
    expect(consentFromCookieString(`${CONSENT_COOKIE}=maybe`)).toBeNull();
    expect(consentFromCookieString("")).toBeNull();
  });
});

describe("tracking needs consent", () => {
  it("stores nothing and sets no visitor cookie before the visitor chooses", async () => {
    const body = await (await view()).json();
    expect(body).toMatchObject({ counted: false, consent: false });
    expect(await viewCount()).toBe(0);
    expect(jar.has(VISITOR_COOKIE)).toBe(false);
  });

  it("stores nothing after Decline", async () => {
    jar.set(CONSENT_COOKIE, "declined");
    expect((await (await view()).json()).counted).toBe(false);
    expect(await viewCount()).toBe(0);
    expect(jar.has(VISITOR_COOKIE)).toBe(false);
  });

  it("ignores a made-up consent value", async () => {
    jar.set(CONSENT_COOKIE, "yes");
    expect((await (await view()).json()).counted).toBe(false);
    expect(await viewCount()).toBe(0);
  });

  it("counts the view and sets the visitor cookie after Accept", async () => {
    jar.set(CONSENT_COOKIE, "accepted");
    expect((await (await view()).json()).counted).toBe(true);
    expect(await viewCount()).toBe(1);
    expect(jar.get(VISITOR_COOKIE)).toMatch(/^[0-9a-f-]{36}$/);
  });
});

describe("POST /api/consent", () => {
  it("saves Accept in a cookie the page can read, for a year", async () => {
    const res = await choose({ choice: "accepted" });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ choice: "accepted", removedViews: 0 });
    const cookie = setCalls.find((c) => c.name === CONSENT_COOKIE)!;
    expect(cookie.value).toBe("accepted");
    expect(cookie.options).toMatchObject({ httpOnly: false, sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 365 });
  });

  it("Decline withdraws consent: deletes this browser's views and the visitor cookie", async () => {
    await prisma.productView.createMany({
      data: [
        { productId: product.id, visitorId: VISITOR, device: "desktop" },
        { productId: product.id, visitorId: VISITOR, device: "mobile" },
        { productId: product.id, visitorId: "33333333-3333-4333-8333-333333333333", device: "desktop" },
      ],
    });
    jar.set(VISITOR_COOKIE, VISITOR);
    jar.set(CONSENT_COOKIE, "accepted");

    const res = await choose({ choice: "declined" });
    expect(await res.json()).toMatchObject({ choice: "declined", removedViews: 2 });
    expect(await viewCount({ visitorId: VISITOR })).toBe(0);
    expect(await viewCount()).toBe(1); // another visitor's view is untouched
    expect(jar.has(VISITOR_COOKIE)).toBe(false);
    expect(jar.get(CONSENT_COOKIE)).toBe("declined");
  });

  it("Decline also deletes the views stored for the signed-in account, so offers end", async () => {
    await prisma.productView.createMany({
      data: [1, 2, 3].map((i) => ({
        productId: product.id, userId: user.id, visitorId: `${PREFIX}old-device-${i}`, device: "desktop",
      })),
    });
    as(user);
    expect((await (await choose({ choice: "declined" })).json()).removedViews).toBe(3);
    expect(await viewCount({ userId: user.id })).toBe(0);
  });

  it("Decline with nothing stored just records the choice", async () => {
    const res = await choose({ choice: "declined" });
    expect(await res.json()).toMatchObject({ removedViews: 0 });
  });

  it("rejects anything but accepted or declined", async () => {
    for (const bad of [{}, { choice: "maybe" }, { choice: 1 }, "not json", "null"]) {
      expect((await choose(bad)).status).toBe(400);
    }
    expect(setCalls).toHaveLength(0);
  });

  it("is rate limited per address", async () => {
    for (let i = 0; i < LIMITS.consentPerIp.limit; i++) expect((await choose({ choice: "accepted" })).status).toBe(200);
    const res = await choose({ choice: "accepted" });
    expect(res.status).toBe(429);
    expect(res.headers.get("Retry-After")).toBeTruthy();
  });
});
