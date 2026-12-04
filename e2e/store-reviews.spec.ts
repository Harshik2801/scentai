import { expect, test, type Page } from "@playwright/test";
import bcrypt from "bcryptjs";
import { prisma } from "../lib/prisma";

/** Store (service) reviews: the footer strip, the /reviews page and who may post. */

const PREFIX = "e2e-store-";
const PASSWORD = "correct-horse-1";
const stamp = Date.now();
const customerEmail = `${PREFIX}customer-${stamp}@example.com`;
const newcomerEmail = `${PREFIX}newcomer-${stamp}@example.com`;

const footer = (page: Page) => page.locator("footer");

async function signIn(page: Page, email: string) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.locator("header").getByRole("link", { name: "Orders" })).toBeVisible();
}

test.beforeAll(async () => {
  const passwordHash = await bcrypt.hash(PASSWORD, 10);
  const customer = await prisma.user.create({
    data: { email: customerEmail, passwordHash, name: "Cora Customer" },
  });
  await prisma.user.create({ data: { email: newcomerEmail, passwordHash, name: "Nia New" } });
  const product = await prisma.product.findFirstOrThrow({ select: { id: true } });
  await prisma.order.create({
    data: {
      userId: customer.id,
      status: "PAID",
      totalCents: 100,
      shipName: "Cora",
      shipLine1: "1 Street",
      shipCity: "Town",
      shipPostalCode: "12345",
      shipCountry: "Land",
      items: { create: { productId: product.id, quantity: 1, priceCents: 100 } },
    },
  });
});

test.afterAll(async () => {
  const users = { email: { startsWith: PREFIX } };
  await prisma.storeReview.deleteMany({ where: { author: users } });
  await prisma.order.deleteMany({ where: { user: users } });
  await prisma.user.deleteMany({ where: users });
  await prisma.$disconnect();
});

test("the footer shows three service reviews and links to all of them", async ({ page }) => {
  await page.goto("/");
  await expect(
    footer(page).getByRole("heading", { name: "What customers say about our service" }),
  ).toBeVisible();
  await expect(footer(page).getByTestId("footer-review")).toHaveCount(3);

  await footer(page).getByRole("link", { name: /Read all reviews/ }).click();
  await expect(page).toHaveURL(/\/reviews$/);
  await expect(page.getByRole("heading", { name: "Customer satisfaction" })).toBeVisible();
  expect(await page.getByTestId("store-review").count()).toBeGreaterThanOrEqual(5);
  await expect(page.getByText("to review our service")).toBeVisible();
});

test("a signed-in user without orders cannot rate the store", async ({ page }) => {
  await signIn(page, newcomerEmail);
  await page.goto("/reviews");
  await expect(page.getByText("You can review our service after your first order.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Submit review" })).toHaveCount(0);
});

test("a customer rates the store once and the review appears in the footer", async ({
  page,
}) => {
  await signIn(page, customerEmail);
  await page.goto("/reviews");
  await page.getByRole("radio", { name: "5 stars" }).click();
  await page.getByLabel("Title").fill("Lovely unboxing");
  await page.getByLabel("Your review").fill("Packed with care and arrived a day early.");
  await page.getByRole("button", { name: "Submit review" }).click();

  await expect(page.getByText("Thanks, you have already reviewed our store.")).toBeVisible();
  // Newest first, so it is now one of the three reviews in the footer.
  await expect(footer(page).getByText("Lovely unboxing")).toBeVisible();
  const row = await prisma.storeReview.findFirstOrThrow({
    where: { author: { email: customerEmail } },
  });
  expect(row).toMatchObject({ rating: 5, authorName: "Cora Customer" });
});
