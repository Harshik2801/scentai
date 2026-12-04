import { expect, test, type Page } from "@playwright/test";
import bcrypt from "bcryptjs";
import { prisma } from "../lib/prisma";

/** Cart page, mock checkout, order pages and verified-buyer reviews, through the real UI. */

const PREFIX = "e2e-checkout-";
const PASSWORD = "correct-horse-1";
const stamp = Date.now();
const buyerEmail = `${PREFIX}buyer-${stamp}@example.com`;
const strangerEmail = `${PREFIX}stranger-${stamp}@example.com`;

let product: { id: string; slug: string; name: string; stock: number; rating: number };

const cartLink = (page: Page) => page.locator("header").getByRole("link", { name: /^Cart, / });

async function signIn(page: Page, email: string) {
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
}

async function addProductToCart(page: Page) {
  await page.goto(`/products/${product.slug}`);
  await page.getByRole("button", { name: "Add to cart" }).click();
  await expect(cartLink(page)).toHaveAccessibleName("Cart, 1 items");
}

test.beforeAll(async () => {
  product = await prisma.product.findFirstOrThrow({
    where: { stock: { gte: 5 } },
    orderBy: { slug: "desc" },
    select: { id: true, slug: true, name: true, stock: true, rating: true },
  });
  const passwordHash = await bcrypt.hash(PASSWORD, 10);
  await prisma.user.createMany({
    data: [
      { email: buyerEmail, passwordHash, name: "Bea Buyer" },
      { email: strangerEmail, passwordHash, name: "Stan Stranger" },
    ],
  });
});

test.afterAll(async () => {
  const users = { email: { startsWith: PREFIX } };
  await prisma.review.deleteMany({ where: { author: users } });
  await prisma.order.deleteMany({ where: { user: users } });
  await prisma.user.deleteMany({ where: users });
  await prisma.product.update({
    where: { id: product.id },
    data: { stock: product.stock, rating: product.rating },
  });
  await prisma.$disconnect();
});

test("cart page: change quantity, see the subtotal, remove the item", async ({ page }) => {
  await addProductToCart(page);
  await cartLink(page).click();
  await expect(page).toHaveURL(/\/cart$/);

  const line = page.getByTestId("cart-line");
  await expect(line).toContainText(product.name);
  const subtotal = page.getByTestId("cart-subtotal");
  const single = await subtotal.textContent();

  await page.getByRole("button", { name: `Increase quantity of ${product.name}` }).click();
  await expect(cartLink(page)).toHaveAccessibleName("Cart, 2 items");
  await expect(subtotal).not.toHaveText(single!);

  await page.reload();
  await expect(cartLink(page)).toHaveAccessibleName("Cart, 2 items");

  await line.getByRole("button", { name: "Remove" }).click();
  await expect(page.getByText("Your cart is empty")).toBeVisible();
});

test("guests are sent to sign in and come back to checkout", async ({ page }) => {
  await addProductToCart(page);
  await page.goto("/checkout");
  await expect(page).toHaveURL(/\/login\?callbackUrl=%2Fcheckout|\/login\?callbackUrl=\/checkout/);
  await signIn(page, strangerEmail);
  await expect(page).toHaveURL(/\/checkout$/);
  await expect(page.getByRole("button", { name: "Place order" })).toBeVisible();
});

test("a signed-in user can check out, see the order, then review the perfume", async ({
  page,
}) => {
  await page.goto("/login");
  await signIn(page, buyerEmail);
  await expect(page.locator("header").getByRole("link", { name: "Orders" })).toBeVisible();

  // Before buying, the review form is not offered.
  await page.goto(`/products/${product.slug}`);
  await expect(page.getByText("Only customers who bought this perfume")).toBeVisible();

  await page.getByRole("button", { name: "Add to cart" }).click();
  await expect(cartLink(page)).toHaveAccessibleName("Cart, 1 items");
  await page.goto("/checkout");

  await page.getByLabel("Street address").fill("12 Rose Lane");
  await page.getByLabel("City").fill("Grasse");
  await page.getByLabel("Postal code").fill("06130");
  await page.getByLabel("Country").fill("France");
  await page.getByRole("button", { name: "Place order" }).click();

  await expect(page).toHaveURL(/\/orders\/[a-z0-9]+\?placed=1$/);
  await expect(page.getByText("Thank you! Your order has been placed.")).toBeVisible();
  await expect(page.getByText("PAID")).toBeVisible();
  await expect(page.getByText("12 Rose Lane")).toBeVisible();
  await expect(cartLink(page)).toHaveAccessibleName("Cart, 0 items");

  const order = await prisma.order.findFirstOrThrow({
    where: { user: { email: buyerEmail } },
    include: { items: true },
  });
  expect(order.status).toBe("PAID");
  expect(order.items[0]).toMatchObject({ productId: product.id, quantity: 1 });
  expect((await prisma.product.findUniqueOrThrow({ where: { id: product.id } })).stock).toBe(
    product.stock - 1,
  );

  await page.goto("/orders");
  await expect(page.getByText(`Order ${order.id.slice(-8).toUpperCase()}`)).toBeVisible();

  // Now the buyer can review it, exactly once.
  await page.goto(`/products/${product.slug}`);
  await page.getByRole("radio", { name: "4 stars" }).click();
  await page.getByLabel("Title").fill("Warm and lasting");
  await page.getByLabel("Your review").fill("Soft amber dry-down that lasts all evening.");
  await page.getByRole("button", { name: "Submit review" }).click();

  await expect(page.getByText("Warm and lasting")).toBeVisible();
  await expect(page.getByText("you have already reviewed this perfume")).toBeVisible();
  const review = await prisma.review.findFirstOrThrow({
    where: { productId: product.id, author: { email: buyerEmail } },
  });
  expect(review).toMatchObject({ rating: 4, authorName: "Bea Buyer" });
});

test("signed-out visitors see a sign-in prompt instead of the review form", async ({ page }) => {
  await page.goto(`/products/${product.slug}`);
  await expect(page.getByRole("link", { name: "Sign in" }).last()).toBeVisible();
  await expect(page.getByText("to review this perfume")).toBeVisible();
  await expect(page.getByRole("button", { name: "Submit review" })).toHaveCount(0);
});
