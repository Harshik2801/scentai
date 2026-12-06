import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/auth", () => ({ auth: vi.fn() }));

import { auth } from "@/auth";
import { POST as chatRoute } from "@/app/api/chatbot/route";
import { POST as cancelRoute } from "@/app/api/orders/[id]/cancel/route";
import { POST as ordersRoute } from "@/app/api/orders/route";
import { loadAccount, MAX_ORDERS_IN_CHAT, orderNumber } from "@/lib/chatbot-account";
import { LIMITS, resetAllRateLimits } from "@/lib/rate-limit";
import { prisma } from "@/lib/prisma";

/**
 * The chatbot and a customer's own orders: who can see what, and who can cancel what.
 * The AI service is replaced by a stub that records what it was sent.
 */
const PREFIX = "vitest-chatorders-";
const stamp = Date.now();
const mockedAuth = vi.mocked(auth as unknown as () => Promise<unknown>);

type U = { id: string; name: string };
let alice: U;
let bob: U;
let product: { id: string; slug: string; name: string; stock: number; priceCents: number };
let outOfStock: { id: string; slug: string };
const SHIP = { shipName: "Alice A", shipLine1: "1 Test Road", shipCity: "Testville", shipPostalCode: "12345", shipCountry: "Testland" };

const as = (u: U | null) =>
  mockedAuth.mockResolvedValue(u ? { user: { id: u.id, name: u.name, role: "CUSTOMER" } } : null);

async function makeOrder(userId: string, status: "PAID" | "SHIPPED" | "CANCELLED" | "PENDING" = "PAID", qty = 1) {
  return prisma.order.create({
    data: {
      userId,
      status,
      totalCents: product.priceCents * qty,
      ...SHIP,
      items: { create: [{ productId: product.id, quantity: qty, priceCents: product.priceCents }] },
    },
    select: { id: true, status: true },
  });
}

const cancel = (id: string) =>
  cancelRoute(new Request(`http://localhost/api/orders/${id}/cancel`, { method: "POST" }), {
    params: Promise.resolve({ id }),
  });

/** Records what the web app sends to the AI service and answers with `reply`. */
function stubAi(reply: unknown = { answer: "ok", sources: [], actions: [] }) {
  const fn = vi.fn(async (_url: string, _init: RequestInit) => Response.json(reply));
  vi.stubGlobal("fetch", fn);
  return fn;
}
const sentToAi = (fn: ReturnType<typeof stubAi>) => JSON.parse(String(fn.mock.calls[0][1].body));
const chat = (body: unknown, ip = "10.1.1.1") =>
  chatRoute(
    new Request("http://localhost/api/chatbot", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-forwarded-for": ip },
      body: JSON.stringify(body),
    }),
  );

beforeAll(async () => {
  const mk = (tag: string) =>
    prisma.user.create({
      data: { email: `${PREFIX}${tag}-${stamp}@example.com`, passwordHash: "x", name: tag },
      select: { id: true, name: true },
    });
  const [a, b] = await Promise.all([mk("alice"), mk("bob")]);
  alice = { id: a.id, name: "alice" };
  bob = { id: b.id, name: "bob" };
  const [first] = await prisma.product.findMany({
    where: { stock: { gt: 5 } },
    take: 1,
    orderBy: { slug: "asc" },
    select: { id: true, slug: true, name: true, stock: true, priceCents: true },
  });
  product = first;
  outOfStock = await prisma.product.create({
    data: {
      slug: `${PREFIX}oos-${stamp}`,
      name: "Chat Test Sold Out",
      brand: "Test House",
      description: "Created by the chatbot order tests.",
      notes: ["Rose"],
      sizeMl: 50,
      priceCents: 5000,
      costCents: 1000,
      stock: 0,
      gender: "unisex",
      rating: 4,
      categoryId: (await prisma.category.findFirstOrThrow()).id,
    },
    select: { id: true, slug: true },
  });
});
afterAll(async () => {
  const ids = [alice.id, bob.id];
  await prisma.order.deleteMany({ where: { userId: { in: ids } } });
  await prisma.product.deleteMany({ where: { slug: { startsWith: PREFIX } } });
  await prisma.user.deleteMany({ where: { id: { in: ids } } });
});
beforeEach(async () => {
  resetAllRateLimits();
  mockedAuth.mockReset();
  await prisma.order.deleteMany({ where: { userId: { in: [alice.id, bob.id] } } });
  await prisma.product.update({ where: { id: product.id }, data: { stock: product.stock } });
});
afterEach(() => vi.unstubAllGlobals());

describe("POST /api/orders/[id]/cancel", () => {
  it("needs a signed-in customer", async () => {
    const order = await makeOrder(alice.id);
    as(null);
    expect((await cancel(order.id)).status).toBe(401);
    expect((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe("PAID");
  });

  it("cancels the customer's own order and puts the stock back", async () => {
    const order = await makeOrder(alice.id, "PAID", 2);
    await prisma.product.update({ where: { id: product.id }, data: { stock: product.stock - 2 } });
    as(alice);
    const res = await cancel(order.id);
    expect(res.status).toBe(200);
    expect((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe("CANCELLED");
    expect((await prisma.product.findUniqueOrThrow({ where: { id: product.id } })).stock).toBe(product.stock);
  });

  it("cannot cancel someone else's order, and answers exactly like an unknown id", async () => {
    const bobs = await makeOrder(bob.id);
    as(alice);
    const other = await cancel(bobs.id);
    const unknown = await cancel("does-not-exist");
    expect(other.status).toBe(404);
    expect(await other.json()).toEqual(await unknown.json());
    expect((await prisma.order.findUniqueOrThrow({ where: { id: bobs.id } })).status).toBe("PAID");
    expect((await prisma.product.findUniqueOrThrow({ where: { id: product.id } })).stock).toBe(product.stock);
  });

  it.each(["SHIPPED", "CANCELLED"] as const)("refuses an order that is %s", async (status) => {
    const order = await makeOrder(alice.id, status);
    as(alice);
    const res = await cancel(order.id);
    expect(res.status).toBe(409);
    expect((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe(status);
  });

  it("restocks only once when asked twice", async () => {
    const order = await makeOrder(alice.id);
    await prisma.product.update({ where: { id: product.id }, data: { stock: product.stock - 1 } });
    as(alice);
    expect((await cancel(order.id)).status).toBe(200);
    expect((await cancel(order.id)).status).toBe(409);
    expect((await prisma.product.findUniqueOrThrow({ where: { id: product.id } })).stock).toBe(product.stock);
  });

  it("is rate limited", async () => {
    as(alice);
    for (let i = 0; i < LIMITS.orderCancelPerUser.limit; i++) await cancel("nope");
    expect((await cancel("nope")).status).toBe(429);
  });
});

describe("what the chatbot is told about orders", () => {
  it("sends a signed-in customer's own orders and nobody else's", async () => {
    const mine = await makeOrder(alice.id);
    const theirs = await makeOrder(bob.id);
    as(alice);
    const fn = stubAi();
    await chat({ message: "where is my order?" });
    const { account } = sentToAi(fn);
    expect(account.signedIn).toBe(true);
    expect(account.orders.map((o: { id: string }) => o.id)).toEqual([mine.id]);
    expect(JSON.stringify(account)).not.toContain(theirs.id);
    expect(account.orders[0]).toMatchObject({
      number: orderNumber(mine.id),
      status: "PAID",
      cancellable: true,
      items: [{ name: product.name, quantity: 1 }],
    });
  });

  it("never sends addresses, emails or user ids", async () => {
    await makeOrder(alice.id);
    as(alice);
    const fn = stubAi();
    await chat({ message: "my orders" });
    const text = JSON.stringify(sentToAi(fn).account);
    for (const secret of ["1 Test Road", "Testville", "12345", "example.com", alice.id]) {
      expect(text).not.toContain(secret);
    }
  });

  it("sends no orders to a visitor who is not signed in", async () => {
    await makeOrder(alice.id);
    as(null);
    const fn = stubAi();
    await chat({ message: "where is my order?" });
    expect(sentToAi(fn).account).toEqual({ signedIn: false, orders: [] });
  });

  it("ignores an account or user id supplied by the browser", async () => {
    await makeOrder(bob.id);
    as(alice);
    const fn = stubAi();
    await chat({
      message: "show orders",
      userId: bob.id,
      account: { signedIn: true, orders: [{ id: "forged" }] },
    });
    const { account } = sentToAi(fn);
    expect(account.orders).toEqual([]);
    expect(JSON.stringify(account)).not.toContain("forged");
  });

  it("sends only the newest orders and marks cancellable ones", async () => {
    for (let i = 0; i < MAX_ORDERS_IN_CHAT + 3; i++) await makeOrder(alice.id, i === 0 ? "SHIPPED" : "PAID");
    const account = await loadAccount(alice.id);
    expect(account.orders).toHaveLength(MAX_ORDERS_IN_CHAT);
    expect(account.orders.every((o) => o.cancellable === (o.status === "PAID" || o.status === "PENDING"))).toBe(true);
  });
});

describe("actions the chatbot proposes", () => {
  const action = (a: object) => ({ productSlug: "", orderId: "", quantity: 1, ...a });
  const reply = (...actions: object[]) => ({ answer: "ok", sources: [], actions: actions.map(action) });

  it("turns a cancel proposal for the customer's own order into a confirm card", async () => {
    const mine = await makeOrder(alice.id);
    as(alice);
    stubAi(reply({ type: "cancel_order", orderId: mine.id }));
    const body = await (await chat({ message: "cancel my order" })).json();
    expect(body.actions).toEqual([
      {
        type: "cancel_order",
        order: expect.objectContaining({ id: mine.id, number: orderNumber(mine.id) }),
      },
    ]);
  });

  it("drops a cancel proposal for another customer's order, a shipped order or an unknown id", async () => {
    const bobs = await makeOrder(bob.id);
    const shipped = await makeOrder(alice.id, "SHIPPED");
    as(alice);
    stubAi(
      reply(
        { type: "cancel_order", orderId: bobs.id },
        { type: "cancel_order", orderId: shipped.id },
        { type: "cancel_order", orderId: "nope" },
      ),
    );
    expect((await (await chat({ message: "cancel" })).json()).actions).toEqual([]);
  });

  it("offers no cancel card to a visitor who is not signed in", async () => {
    const mine = await makeOrder(alice.id);
    as(null);
    stubAi(reply({ type: "cancel_order", orderId: mine.id }));
    expect((await (await chat({ message: "cancel" })).json()).actions).toEqual([]);
  });

  it("adds an add-to-cart button with the real price, and drops unknown or sold-out perfumes", async () => {
    as(null);
    stubAi(
      reply(
        { type: "add_to_cart", productSlug: product.slug, quantity: 2 },
        { type: "add_to_cart", productSlug: "no-such-perfume" },
        { type: "add_to_cart", productSlug: outOfStock.slug },
      ),
    );
    const { actions } = await (await chat({ message: "add it" })).json();
    expect(actions).toHaveLength(1);
    expect(actions[0]).toMatchObject({
      type: "add_to_cart",
      quantity: 2,
      product: { id: product.id, priceCents: product.priceCents, name: product.name },
    });
  });

  it("caps the quantity at the stock and at five", async () => {
    await prisma.product.update({ where: { id: product.id }, data: { stock: 3 } });
    as(null);
    stubAi(reply({ type: "add_to_cart", productSlug: product.slug, quantity: 5 }));
    expect((await (await chat({ message: "add" })).json()).actions[0].quantity).toBe(3);
  });

  it("asks a visitor to sign in before ordering", async () => {
    as(null);
    stubAi(reply({ type: "order", productSlug: product.slug }));
    const { actions } = await (await chat({ message: "order it" })).json();
    expect(actions[0]).toMatchObject({ type: "order", signedIn: false });
    expect(actions[0].shipping.line1).toBe("");
  });

  it("prefills the order form from the customer's own last order", async () => {
    await makeOrder(alice.id);
    await makeOrder(bob.id);
    as(alice);
    stubAi(reply({ type: "order", productSlug: product.slug, quantity: 1 }));
    const { actions } = await (await chat({ message: "order it" })).json();
    expect(actions[0]).toMatchObject({
      type: "order",
      signedIn: true,
      shipping: { name: "Alice A", line1: "1 Test Road", city: "Testville" },
    });
  });

  it("an order placed from the chat card goes through the normal checkout and its checks", async () => {
    as(alice);
    const place = (body: unknown) =>
      ordersRoute(
        new Request("http://localhost/api/orders", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }),
      );
    const shipping = { name: "Alice A", line1: "1 Test Road", city: "Testville", postalCode: "12345", country: "Testland" };
    const stale = await place({ items: [{ productId: product.id, quantity: 1 }], shipping, expectedTotalCents: 1 });
    expect(stale.status).toBe(409);
    expect((await stale.json()).priceChanged).toBe(true);
    const ok = await place({
      items: [{ productId: product.id, quantity: 1 }],
      shipping,
      expectedTotalCents: product.priceCents,
    });
    expect(ok.status).toBe(201);
    expect((await prisma.product.findUniqueOrThrow({ where: { id: product.id } })).stock).toBe(product.stock - 1);
  });
});
