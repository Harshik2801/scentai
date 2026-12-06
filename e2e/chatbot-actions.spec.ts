import { expect, test, type Page } from "@playwright/test";
import bcrypt from "bcryptjs";
import { prisma } from "../lib/prisma";

/**
 * Buttons the chat assistant proposes: add to cart, order, cancel. The AI answer is faked with
 * page.route (the proposal), but the buttons call the REAL order endpoints and database, so
 * these tests show that nothing happens before the click and that the checks are real.
 */
const PREFIX = "e2e-chatact-";
const PASSWORD = "correct-horse-1";
const stamp = Date.now();
const email = `${PREFIX}user-${stamp}@example.com`;
let userId: string;
let product: { id: string; slug: string; name: string; stock: number; priceCents: number };

const view = () => ({
  id: product.id,
  slug: product.slug,
  name: product.name,
  priceCents: product.priceCents,
  image: "",
  maxQuantity: 5,
});
const blankShipping = { name: "", line1: "", city: "", postalCode: "", country: "" };

async function propose(page: Page, answer: string, action: object) {
  await page.route("**/api/chatbot", (route) =>
    route.fulfill({ json: { answer, sources: [], actions: [action] } }),
  );
}
async function ask(page: Page, text: string) {
  await page.goto("/");
  await page.getByTestId("chat-open").click();
  await page.getByLabel("Your question").fill(text);
  await page.getByRole("button", { name: "Send" }).click();
}
async function signIn(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).not.toHaveURL(/\/login/);
}

test.beforeAll(async () => {
  product = await prisma.product.findFirstOrThrow({
    where: { stock: { gte: 5 } },
    orderBy: { slug: "asc" },
    select: { id: true, slug: true, name: true, stock: true, priceCents: true },
  });
  const user = await prisma.user.create({
    data: { email, passwordHash: await bcrypt.hash(PASSWORD, 10), name: "Cora Chat" },
    select: { id: true },
  });
  userId = user.id;
});
test.afterAll(async () => {
  await prisma.order.deleteMany({ where: { userId } });
  await prisma.user.deleteMany({ where: { id: userId } });
  await prisma.product.update({ where: { id: product.id }, data: { stock: product.stock } });
  await prisma.$disconnect();
});
test.beforeEach(async () => {
  await prisma.order.deleteMany({ where: { userId } });
  await prisma.product.update({ where: { id: product.id }, data: { stock: product.stock } });
});

test("add to cart: a button adds the perfume to the cart", async ({ page }) => {
  await propose(page, "Oud Noir would suit you.", { type: "add_to_cart", product: view(), quantity: 2 });
  await ask(page, "something woody");
  const card = page.getByTestId("chat-action-cart");
  await card.getByRole("button", { name: new RegExp(`Add 2 x ${product.name}`) }).click();
  await expect(card).toContainText("Added 2");
  await expect(page.locator("header").getByRole("link", { name: /^Cart, / })).toHaveAccessibleName("Cart, 2 items");
});

test("order: a visitor is sent to sign in, and nothing is created", async ({ page }) => {
  await propose(page, "You can order it below.", {
    type: "order",
    product: view(),
    quantity: 1,
    signedIn: false,
    shipping: blankShipping,
  });
  await ask(page, "order it");
  const card = page.getByTestId("chat-action-order");
  await expect(card.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", /\/login\?callbackUrl=/);
  await expect(card.getByRole("button", { name: /Place order/ })).toHaveCount(0);
  expect(await prisma.order.count({ where: { userId } })).toBe(0);
});

test("order: nothing is ordered until the customer fills in the address and confirms", async ({ page }) => {
  await signIn(page);
  await propose(page, "Fill in your address below.", {
    type: "order",
    product: view(),
    quantity: 2,
    signedIn: true,
    shipping: { ...blankShipping, name: "Cora Chat" },
  });
  await ask(page, "order two of those");
  const card = page.getByTestId("chat-action-order");
  const total = `$${((product.priceCents * 2) / 100).toFixed(2)}`;
  await expect(card.getByRole("button", { name: `Place order (${total})` })).toBeVisible();
  expect(await prisma.order.count({ where: { userId } })).toBe(0);

  await card.getByLabel("Street address").fill("1 Chat Street");
  await card.getByLabel("City").fill("Chatville");
  await card.getByLabel("Postal code").fill("55555");
  await card.getByLabel("Country").fill("Chatland");
  await card.getByRole("button", { name: /Place order/ }).click();

  await expect(card).toContainText("Order placed");
  const orders = await prisma.order.findMany({ where: { userId }, include: { items: true } });
  expect(orders).toHaveLength(1);
  expect(orders[0]).toMatchObject({ status: "PAID", shipLine1: "1 Chat Street", totalCents: product.priceCents * 2 });
  expect(orders[0].items[0]).toMatchObject({ productId: product.id, quantity: 2 });
  expect((await prisma.product.findUniqueOrThrow({ where: { id: product.id } })).stock).toBe(product.stock - 2);
});

test("cancel: needs a confirmation, then cancels the order and restocks", async ({ page }) => {
  const order = await prisma.order.create({
    data: {
      userId,
      status: "PAID",
      totalCents: product.priceCents,
      shipName: "Cora Chat",
      shipLine1: "1 Chat Street",
      shipCity: "Chatville",
      shipPostalCode: "55555",
      shipCountry: "Chatland",
      items: { create: [{ productId: product.id, quantity: 1, priceCents: product.priceCents }] },
    },
  });
  await prisma.product.update({ where: { id: product.id }, data: { stock: product.stock - 1 } });
  await signIn(page);
  const number = order.id.slice(-8).toUpperCase();
  await propose(page, "Confirm with the button below.", {
    type: "cancel_order",
    order: { id: order.id, number, totalCents: order.totalCents, summary: `1 x ${product.name}` },
  });
  await ask(page, "cancel my order");

  const card = page.getByTestId("chat-action-cancel");
  await card.getByRole("button", { name: new RegExp(`Cancel order ${number}`) }).click();
  // First click only asks "are you sure": nothing is cancelled yet.
  expect((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe("PAID");
  await card.getByRole("button", { name: "Keep it" }).click();
  await expect(card).toContainText("unchanged");
  expect((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe("PAID");

  // Ask again and confirm.
  await page.getByLabel("Your question").fill("cancel it please");
  await page.getByRole("button", { name: "Send" }).click();
  const second = page.getByTestId("chat-action-cancel").last();
  await second.getByRole("button", { name: new RegExp(`Cancel order ${number}`) }).click();
  await second.getByRole("button", { name: "Yes, cancel order" }).click();
  await expect(second).toContainText("is cancelled");
  expect((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe("CANCELLED");
  expect((await prisma.product.findUniqueOrThrow({ where: { id: product.id } })).stock).toBe(product.stock);
});

test("cancel: a forged card for someone else's order is refused by the server", async ({ page }) => {
  // The order belongs to another customer.
  const other = await prisma.user.create({
    data: { email: `${PREFIX}other-${stamp}@example.com`, passwordHash: "x", name: "Other" },
  });
  const theirs = await prisma.order.create({
    data: {
      userId: other.id,
      status: "PAID",
      totalCents: 100,
      shipName: "Other",
      shipLine1: "2 Other Road",
      shipCity: "Elsewhere",
      shipPostalCode: "99999",
      shipCountry: "Land",
      items: { create: [{ productId: product.id, quantity: 1, priceCents: 100 }] },
    },
  });
  try {
    await signIn(page);
    await propose(page, "Confirm below.", {
      type: "cancel_order",
      order: { id: theirs.id, number: "FORGED", totalCents: 100, summary: "forged" },
    });
    await ask(page, "cancel");
    const card = page.getByTestId("chat-action-cancel");
    await card.getByRole("button", { name: /Cancel order FORGED/ }).click();
    await card.getByRole("button", { name: "Yes, cancel order" }).click();
    await expect(card.getByRole("alert")).toContainText(/not found/i);
    expect((await prisma.order.findUniqueOrThrow({ where: { id: theirs.id } })).status).toBe("PAID");
  } finally {
    await prisma.order.deleteMany({ where: { userId: other.id } });
    await prisma.user.delete({ where: { id: other.id } });
  }
});
