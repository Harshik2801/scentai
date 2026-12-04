import { expect, test, type Page } from "@playwright/test";
import bcrypt from "bcryptjs";
import { prisma } from "../lib/prisma";

/** Open-redirect protection on /login and the sign-in lockout message. */

const PREFIX = "e2e-security-";
const PASSWORD = "correct-horse-1";
const stamp = Date.now();
const userEmail = `${PREFIX}user-${stamp}@example.com`;
const lockedEmail = `${PREFIX}locked-${stamp}@example.com`;

async function submit(page: Page, email: string, password: string) {
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
}

test.beforeAll(async () => {
  const passwordHash = await bcrypt.hash(PASSWORD, 10);
  await prisma.user.createMany({
    data: [
      { email: userEmail, passwordHash, name: "Safe User" },
      { email: lockedEmail, passwordHash, name: "Locked User" },
    ],
  });
});

test.afterAll(async () => {
  await prisma.user.deleteMany({ where: { email: { startsWith: PREFIX } } });
  await prisma.$disconnect();
});

test("a callbackUrl pointing to another site is ignored after sign-in", async ({ page }) => {
  await page.goto("/login?callbackUrl=https://example.com/phishing");
  await submit(page, userEmail, PASSWORD);
  await expect(page.locator("header").getByRole("link", { name: "Orders" })).toBeVisible();
  const url = new URL(page.url());
  expect(url.host).toBe("localhost:3100");
  expect(url.pathname).toBe("/");
});

test("a same-site callbackUrl is still followed", async ({ page }) => {
  await page.goto("/login?callbackUrl=/orders");
  await submit(page, userEmail, PASSWORD);
  await expect(page).toHaveURL(/\/orders$/);
  await expect(page.getByRole("heading", { name: "Your orders" })).toBeVisible();
});

test("after 5 wrong passwords the account is locked, even for the right one", async ({
  page,
}) => {
  await page.goto("/login");
  for (let i = 0; i < 5; i++) {
    await submit(page, lockedEmail, "wrong-password");
    await expect(page.getByText("Invalid email or password")).toBeVisible();
  }
  await submit(page, lockedEmail, PASSWORD);
  await expect(page.getByText("Too many failed sign-in attempts")).toBeVisible();
  await expect(page).toHaveURL(/\/login/);
});
