import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// Only the session is faked; everything else (zod, Prisma, PostgreSQL) is real.
vi.mock("@/auth", () => ({ auth: vi.fn() }));

import { auth } from "@/auth";
import { POST as placeOrder } from "@/app/api/orders/route";
import { prisma } from "@/lib/prisma";
import { resetAllRateLimits } from "@/lib/rate-limit";

const PREFIX = "vitest-orders-";
const mockedAuth = vi.mocked(auth as unknown as () => Promise<unknown>);

const shipping = {
  name: "Test Buyer",
  line1: "1 Test Street",
  city: "Testville",
  postalCode: "12345",
  country: "Testland",
};

let userId: string;
let product: { id: string; priceCents: number; stock: number };
let other: { id: string; priceCents: number; stock: number };

function post(body: unknown) {
  return placeOrder(
    new Request("http://localhost/api/orders", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  );
}

const stockOf = async (id: string) =>
  (await prisma.product.findUniqueOrThrow({ where: { id } })).stock;

beforeAll(async () => {
  const user = await prisma.user.create({
    data: { email: `${PREFIX}${Date.now()}@example.com`, passwordHash: "x" },
  });
  userId = user.id;
  const rows = await prisma.product.findMany({
    where: { stock: { gte: 5 } },
    orderBy: { slug: "asc" },
    take: 2,
    select: { id: true, priceCents: true, stock: true },
  });
  [product, other] = rows;
});

beforeEach(() => {
  resetAllRateLimits();
  mockedAuth.mockResolvedValue({ user: { id: userId, name: "Test Buyer", role: "CUSTOMER" } });
});

afterAll(async () => {
  // Undo every change: orders (items cascade), the user, and the stock levels.
  await prisma.order.deleteMany({ where: { user: { email: { startsWith: PREFIX } } } });
  await prisma.user.deleteMany({ where: { email: { startsWith: PREFIX } } });
  await prisma.product.update({ where: { id: product.id }, data: { stock: product.stock } });
  await prisma.product.update({ where: { id: other.id }, data: { stock: other.stock } });
  await prisma.$disconnect();
});

describe("POST /api/orders", () => {
  it("rejects guests with 401", async () => {
    mockedAuth.mockResolvedValue(null);
    const res = await post({ items: [{ productId: product.id, quantity: 1 }], shipping });
    expect(res.status).toBe(401);
  });

  it("rejects an empty cart and a missing address with 400", async () => {
    expect((await post({ items: [], shipping })).status).toBe(400);
    const res = await post({ items: [{ productId: product.id, quantity: 1 }], shipping: {} });
    expect(res.status).toBe(400);
  });

  it("rejects quantities that are not positive integers", async () => {
    for (const quantity of [0, -1, 1.5, 21, "2"]) {
      const res = await post({ items: [{ productId: product.id, quantity }], shipping });
      expect(res.status).toBe(400);
    }
  });

  it("creates a PAID order priced from the database and decrements stock", async () => {
    const before = await stockOf(product.id);
    // priceCents sent by the client is ignored (zod strips unknown keys).
    const res = await post({
      items: [
        { productId: product.id, quantity: 2, priceCents: 1 },
        { productId: other.id, quantity: 1 },
      ],
      shipping,
    });
    expect(res.status).toBe(201);
    const { order } = (await res.json()) as { order: { id: string; totalCents: number } };
    expect(order.totalCents).toBe(product.priceCents * 2 + other.priceCents);

    const row = await prisma.order.findUniqueOrThrow({
      where: { id: order.id },
      include: { items: true },
    });
    expect(row.status).toBe("PAID");
    expect(row.userId).toBe(userId);
    expect(row.shipCity).toBe("Testville");
    expect(row.items.find((i) => i.productId === product.id)?.priceCents).toBe(
      product.priceCents,
    );
    expect(await stockOf(product.id)).toBe(before - 2);
  });

  it("returns 409 and changes nothing when stock is too low", async () => {
    const beforeA = await stockOf(product.id);
    const beforeB = await stockOf(other.id);
    await prisma.product.update({ where: { id: other.id }, data: { stock: 1 } });

    const res = await post({
      items: [
        { productId: product.id, quantity: 1 },
        { productId: other.id, quantity: 2 },
      ],
      shipping,
    });
    expect(res.status).toBe(409);
    // The transaction rolled back the first item's decrement too.
    expect(await stockOf(product.id)).toBe(beforeA);
    expect(await stockOf(other.id)).toBe(1);
    await prisma.product.update({ where: { id: other.id }, data: { stock: beforeB } });
  });

  it("returns 409 for an unknown product", async () => {
    const res = await post({ items: [{ productId: "does-not-exist", quantity: 1 }], shipping });
    expect(res.status).toBe(409);
  });

  it("sells the last bottle only once when two checkouts race", async () => {
    const before = await stockOf(other.id);
    await prisma.product.update({ where: { id: other.id }, data: { stock: 1 } });
    const body = { items: [{ productId: other.id, quantity: 1 }], shipping };

    const statuses = (await Promise.all([post(body), post(body)])).map((r) => r.status).sort();
    expect(statuses).toEqual([201, 409]);
    expect(await stockOf(other.id)).toBe(0);
    await prisma.product.update({ where: { id: other.id }, data: { stock: before } });
  });
});
