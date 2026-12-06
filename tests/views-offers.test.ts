import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/auth", () => ({ auth: vi.fn() }));

// next/headers cookies() only works inside a real request, so give the route a tiny fake jar.
const jar = new Map<string, string>();
const setCalls: { name: string; value: string; options: Record<string, unknown> }[] = [];
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name) } : undefined),
    set: (name: string, value: string, options: Record<string, unknown>) => {
      jar.set(name, value);
      setCalls.push({ name, value, options });
    },
  }),
}));

import { auth } from "@/auth";
import { POST as viewRoute } from "@/app/api/products/[slug]/view/route";
import { GET as cartPricingRoute } from "@/app/api/cart-pricing/route";
import { POST as ordersRoute } from "@/app/api/orders/route";
import {
  discountedCents,
  getOffers,
  OFFER_PERCENT,
  OFFER_VIEWS_NEEDED,
  OFFER_WINDOW_MS,
} from "@/lib/offers";
import { createOrder, PriceChangedError } from "@/lib/orders";
import { LIMITS, resetAllRateLimits } from "@/lib/rate-limit";
import { CONSENT_COOKIE } from "@/lib/consent";
import { VISITOR_COOKIE } from "@/lib/views";
import { prisma } from "@/lib/prisma";

const PREFIX = "vitest-views-";
const stamp = Date.now();
const mockedAuth = vi.mocked(auth as unknown as () => Promise<unknown>);
const PHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";
const DESKTOP = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0 Safari/537.36";

let user: { id: string };
let other: { id: string };
let product: { id: string; slug: string; priceCents: number; stock: number };
let second: { id: string; priceCents: number; stock: number };

const as = (u: { id: string } | null) =>
  mockedAuth.mockResolvedValue(u ? { user: { id: u.id, name: "T", role: "CUSTOMER" } } : null);

const view = (slug: string, ua = DESKTOP) =>
  viewRoute(new Request(`http://localhost/api/products/${slug}/view`, { method: "POST", headers: { "user-agent": ua } }), {
    params: Promise.resolve({ slug }),
  });

/** Insert views directly, `agoMs` milliseconds in the past. */
const addViews = (userId: string | null, productId: string, agoMs: number[]) =>
  prisma.productView.createMany({
    data: agoMs.map((ago) => ({
      productId,
      userId,
      visitorId: `${PREFIX}${userId ?? "anon"}`,
      device: "desktop",
      createdAt: new Date(Date.now() - ago),
    })),
  });

const HOUR = 3_600_000;
const SHIPPING = { name: "Test Buyer", line1: "1 Test Street", city: "Town", postalCode: "12345", country: "Land" };

async function makeProduct(tag: string, priceCents: number, stock = 20) {
  const category = await prisma.category.findFirstOrThrow();
  return prisma.product.create({
    data: {
      slug: `${PREFIX}${tag}-${stamp}`,
      name: `Views ${tag}`,
      brand: "Test House",
      description: "Created by the views tests.",
      notes: ["Rose"],
      sizeMl: 50,
      priceCents,
      costCents: Math.round(priceCents / 3),
      stock,
      genderOption: { connect: { slug: "unisex" } },
      category: { connect: { id: category.id } },
    },
    select: { id: true, slug: true, priceCents: true, stock: true },
  });
}

beforeAll(async () => {
  const mk = (tag: string) =>
    prisma.user.create({
      data: { email: `${PREFIX}${tag}-${stamp}@example.com`, passwordHash: "x" },
      select: { id: true },
    });
  user = await mk("user");
  other = await mk("other");
  product = await makeProduct("a", 20_000);
  second = await makeProduct("b", 10_000);
});
beforeEach(async () => {
  resetAllRateLimits();
  jar.clear();
  jar.set(CONSENT_COOKIE, "accepted"); // these tests are about visitors who allowed tracking
  setCalls.length = 0;
  as(null);
  await prisma.productView.deleteMany({ where: { productId: { in: [product.id, second.id] } } });
  await prisma.orderItem.deleteMany({ where: { productId: { in: [product.id, second.id] } } });
  await prisma.order.deleteMany({ where: { userId: { in: [user.id, other.id] } } });
  await prisma.product.update({ where: { id: product.id }, data: { stock: 20, priceCents: 20_000 } });
});
afterAll(async () => {
  await prisma.orderItem.deleteMany({ where: { product: { slug: { startsWith: PREFIX } } } });
  await prisma.order.deleteMany({ where: { user: { email: { startsWith: PREFIX } } } });
  await prisma.product.deleteMany({ where: { slug: { startsWith: PREFIX } } }); // cascades to views
  await prisma.user.deleteMany({ where: { email: { startsWith: PREFIX } } });
  await prisma.$disconnect();
});

describe("POST /api/products/[slug]/view", () => {
  it("records a view with a device class and sets an anonymous visitor cookie", async () => {
    const res = await view(product.slug, PHONE);
    expect(res.status).toBe(200);
    expect((await res.json()).counted).toBe(true);

    const rows = await prisma.productView.findMany({ where: { productId: product.id } });
    expect(rows).toHaveLength(1);
    expect(rows[0].device).toBe("mobile");
    expect(rows[0].userId).toBeNull();
    expect(rows[0].visitorId).toMatch(/^[0-9a-f-]{36}$/);
    // Privacy: the table has no column for the IP address or the User-Agent text.
    expect(Object.keys(rows[0]).sort()).toEqual(["createdAt", "device", "id", "productId", "userId", "visitorId"]);

    const cookie = setCalls.find((c) => c.name === VISITOR_COOKIE)!;
    expect(cookie.value).toBe(rows[0].visitorId);
    expect(cookie.options).toMatchObject({ httpOnly: true, sameSite: "lax", path: "/" });
  });

  it("counts a reload within a minute once, and reuses the visitor cookie", async () => {
    await view(product.slug);
    const again = await view(product.slug);
    expect((await again.json()).counted).toBe(false);
    expect(await prisma.productView.count({ where: { productId: product.id } })).toBe(1);
    expect(setCalls.filter((c) => c.name === VISITOR_COOKIE)).toHaveLength(1);
    // A different perfume is a separate view.
    await view(`${PREFIX}b-${stamp}`);
    expect(await prisma.productView.count({ where: { productId: second.id } })).toBe(1);
  });

  it("ignores crawlers and command-line clients", async () => {
    const res = await view(product.slug, "Mozilla/5.0 (compatible; Googlebot/2.1)");
    expect((await res.json()).counted).toBe(false);
    expect((await view(product.slug, "curl/8.0")).status).toBe(200);
    expect(await prisma.productView.count({ where: { productId: product.id } })).toBe(0);
  });

  it("returns 404 for an unknown perfume and 429 when one visitor floods it", async () => {
    expect((await view("no-such-perfume")).status).toBe(404);
    const flooded = `${PREFIX}flood`;
    jar.set(VISITOR_COOKIE, "11111111-1111-4111-8111-111111111111");
    for (let i = 0; i < LIMITS.viewsPerVisitor.limit; i++) await view(product.slug);
    void flooded;
    expect((await view(product.slug)).status).toBe(429);
  });

  it("stores the signed-in user, and unlocks the offer on the third view", async () => {
    as(user);
    await addViews(user.id, product.id, [3 * HOUR, 2 * HOUR]);
    const res = await view(product.slug);
    const body = await res.json();
    expect(body.counted).toBe(true);
    expect(body.newOffer).toBe(true);
    expect(body.offer.percent).toBe(OFFER_PERCENT);
    expect(new Date(body.offer.expiresAt).getTime()).toBeGreaterThan(Date.now());
  });

  it("gives no offer to a signed-out visitor, however often they look", async () => {
    await addViews(null, product.id, [3 * HOUR, 2 * HOUR, HOUR]);
    const body = await (await view(product.slug)).json();
    expect(body.offer).toBeNull();
    expect(body.newOffer).toBe(false);
  });
});

describe("viewer offers", () => {
  it("needs three views in 24 hours of the same perfume", async () => {
    await addViews(user.id, product.id, [HOUR, 2 * HOUR]);
    expect((await getOffers(user.id, [product.id])).size).toBe(0);
    await addViews(user.id, product.id, [3 * HOUR]);
    const offers = await getOffers(user.id, [product.id]);
    expect(offers.get(product.id)?.percent).toBe(5);
    expect(OFFER_VIEWS_NEEDED).toBe(3);
  });

  it("does not count views older than 24 hours, and expires when they age out", async () => {
    await addViews(user.id, product.id, [HOUR, 2 * HOUR, OFFER_WINDOW_MS + HOUR]);
    expect((await getOffers(user.id, [product.id])).size).toBe(0);

    await prisma.productView.deleteMany({ where: { productId: product.id } });
    await addViews(user.id, product.id, [HOUR, 2 * HOUR, 20 * HOUR]);
    const offer = (await getOffers(user.id, [product.id])).get(product.id)!;
    // lasts until the third-newest view (20 hours old) leaves the window: about 4 hours from now
    expect(offer.expiresAt.getTime() - Date.now()).toBeGreaterThan(3.9 * HOUR);
    expect(offer.expiresAt.getTime() - Date.now()).toBeLessThan(4.1 * HOUR);
    // 5 hours later the same views no longer qualify
    const later = new Date(Date.now() + 5 * HOUR);
    expect((await getOffers(user.id, [product.id], undefined, later)).size).toBe(0);
  });

  it("belongs to one shopper and one perfume", async () => {
    await addViews(user.id, product.id, [HOUR, 2 * HOUR, 3 * HOUR]);
    expect((await getOffers(other.id, [product.id])).size).toBe(0);
    expect((await getOffers(user.id, [second.id])).size).toBe(0);
    expect((await getOffers(user.id, [])).size).toBe(0);
  });

  it("is gone once the shopper has bought that perfume", async () => {
    await addViews(user.id, product.id, [HOUR, 2 * HOUR, 3 * HOUR]);
    await prisma.order.create({
      data: {
        userId: user.id,
        status: "PAID",
        totalCents: 100,
        shipName: "T",
        shipLine1: "1 St",
        shipCity: "T",
        shipPostalCode: "12345",
        shipCountry: "L",
        items: { create: { productId: product.id, quantity: 1, priceCents: 100 } },
      },
    });
    expect((await getOffers(user.id, [product.id])).size).toBe(0);
  });

  it("discountedCents rounds to whole cents", () => {
    expect(discountedCents(20_000, 5)).toBe(19_000);
    expect(discountedCents(12_999, 5)).toBe(12_349);
  });
});

describe("checkout with a viewer offer", () => {
  const order = (items: { productId: string; quantity: number }[], expectedTotalCents?: number) => ({
    items,
    shipping: SHIPPING,
    ...(expectedTotalCents === undefined ? {} : { expectedTotalCents }),
  });

  it("charges the discounted price for that perfume only, and records it", async () => {
    await addViews(user.id, product.id, [HOUR, 2 * HOUR, 3 * HOUR]);
    const placed = await createOrder(
      user.id,
      order([
        { productId: product.id, quantity: 2 },
        { productId: second.id, quantity: 1 },
      ]),
    );
    expect(placed.totalCents).toBe(19_000 * 2 + 10_000);
    const items = await prisma.orderItem.findMany({ where: { orderId: placed.id } });
    const a = items.find((i) => i.productId === product.id)!;
    const b = items.find((i) => i.productId === second.id)!;
    expect([a.priceCents, a.discountPercent]).toEqual([19_000, 5]);
    expect([b.priceCents, b.discountPercent]).toEqual([10_000, 0]);
  });

  it("charges the full price to a shopper with no offer, and never raises a price", async () => {
    await addViews(user.id, product.id, [HOUR, 2 * HOUR, 3 * HOUR]);
    const placed = await createOrder(other.id, order([{ productId: product.id, quantity: 1 }]));
    expect(placed.totalCents).toBe(20_000);
    // looking at a perfume many times never makes it cost more than the list price
    await addViews(user.id, second.id, Array.from({ length: 12 }, (_, i) => (i + 1) * 1000));
    const p = await createOrder(user.id, order([{ productId: second.id, quantity: 1 }]));
    expect(p.totalCents).toBeLessThanOrEqual(10_000);
  });

  it("refuses to charge a total different from the one the shopper saw", async () => {
    await addViews(user.id, product.id, [HOUR, 2 * HOUR, 3 * HOUR]);
    // The shopper saw the full price (20 000), but the offer is now active: 19 000.
    await expect(createOrder(user.id, order([{ productId: product.id, quantity: 1 }], 20_000))).rejects.toMatchObject({
      name: "PriceChangedError",
      totalCents: 19_000,
    });
    await expect(createOrder(user.id, order([{ productId: product.id, quantity: 1 }], 20_000))).rejects.toBeInstanceOf(
      PriceChangedError,
    );
    // Nothing was charged and no stock was taken.
    expect((await prisma.product.findUniqueOrThrow({ where: { id: product.id } })).stock).toBe(20);
    expect(await prisma.order.count({ where: { userId: user.id } })).toBe(0);
    // With the right total it goes through.
    const ok = await createOrder(user.id, order([{ productId: product.id, quantity: 1 }], 19_000));
    expect(ok.totalCents).toBe(19_000);
  });

  it("catches a price changed by an admin after the cart was filled", async () => {
    await prisma.product.update({ where: { id: product.id }, data: { priceCents: 21_000 } });
    await expect(createOrder(other.id, order([{ productId: product.id, quantity: 1 }], 20_000))).rejects.toMatchObject({
      totalCents: 21_000,
    });
  });

  it("POST /api/orders answers 409 with the new total when the total changed", async () => {
    as(user);
    await addViews(user.id, product.id, [HOUR, 2 * HOUR, 3 * HOUR]);
    const res = await ordersRoute(
      new Request("http://localhost/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(order([{ productId: product.id, quantity: 1 }], 20_000)),
      }),
    );
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ priceChanged: true, totalCents: 19_000 });
  });

  it("still accepts orders that do not send an expected total", async () => {
    const placed = await createOrder(other.id, order([{ productId: product.id, quantity: 1 }]));
    expect(placed.totalCents).toBe(20_000);
  });
});

describe("GET /api/cart-pricing", () => {
  const get = (ids: string) => cartPricingRoute(new Request(`http://localhost/api/cart-pricing?ids=${ids}`));

  it("returns today's price for each item, with no offer for a signed-out visitor", async () => {
    const res = await get(`${product.id},${second.id},unknown`);
    const { items } = (await res.json()) as { items: Record<string, { priceCents: number; unitCents: number; offerPercent: number }> };
    expect(items[product.id]).toMatchObject({ priceCents: 20_000, unitCents: 20_000, offerPercent: 0 });
    expect(items[second.id].priceCents).toBe(10_000);
    expect(items.unknown).toBeUndefined();
    expect(res.headers.get("Cache-Control")).toBe("no-store");
  });

  it("shows the viewer offer to the shopper who earned it, and only to them", async () => {
    await addViews(user.id, product.id, [HOUR, 2 * HOUR, 3 * HOUR]);
    as(user);
    const mine = (await (await get(product.id)).json()).items[product.id];
    expect(mine).toMatchObject({ offerPercent: 5, unitCents: 19_000, priceCents: 20_000 });
    as(other);
    expect((await (await get(product.id)).json()).items[product.id].offerPercent).toBe(0);
    as(null);
    expect((await (await get(product.id)).json()).items[product.id].unitCents).toBe(20_000);
  });

  it("handles an empty list", async () => {
    expect(await (await get("")).json()).toEqual({ items: {} });
  });
});
