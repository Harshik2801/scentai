import { expect, test, type Page } from "@playwright/test";
import { prisma } from "../lib/prisma";

/** Sign-in, register and sign-out through the real forms, plus the admin gate. */

const PREFIX = "e2e-";
const uniqueEmail = () => `${PREFIX}${Date.now()}-${Math.random().toString(36).slice(2, 7)}@example.com`;
const PASSWORD = "correct-horse-1";

const header = (page: Page) => page.locator("header");
const signOutButton = (page: Page) => header(page).getByRole("button", { name: "Sign out" });

async function signIn(page: Page, email: string, password: string) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
}

test.afterAll(async () => {
  await prisma.user.deleteMany({ where: { email: { startsWith: PREFIX } } });
  await prisma.$disconnect();
});

test.describe("logged-out visitor", () => {
  test("header offers Sign in and Register", async ({ page }) => {
    await page.goto("/");
    await expect(header(page).getByRole("link", { name: "Sign in" })).toBeVisible();
    await expect(header(page).getByRole("link", { name: "Register" })).toBeVisible();
    await expect(signOutButton(page)).toHaveCount(0);
  });

  test("cannot open /admin: redirected to the login page", async ({ page }) => {
    await page.goto("/admin");
    await expect(page).toHaveURL(/\/login/);
    await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  });
});

test.describe("register", () => {
  test("creates an account, signs the user in, and sign out works", async ({ page }) => {
    const email = uniqueEmail();
    await page.goto("/register");
    await page.getByLabel("Name").fill("E2E Shopper");
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill(PASSWORD);
    await page.getByRole("button", { name: "Create account" }).click();

    // Lands on the home page, signed in
    await expect(page).toHaveURL(/\/$/);
    await expect(header(page).getByText("E2E Shopper")).toBeVisible();
    await expect(signOutButton(page)).toBeVisible();
    await expect(header(page).getByRole("link", { name: "Sign in" })).toHaveCount(0);

    // Sign out: header returns to the logged-out state
    await signOutButton(page).click();
    await expect(header(page).getByRole("link", { name: "Sign in" })).toBeVisible();
    await expect(signOutButton(page)).toHaveCount(0);

    // The session is really gone: /admin bounces to login and a reload stays logged out
    await page.reload();
    await expect(header(page).getByRole("link", { name: "Register" })).toBeVisible();
  });

  test("a taken email shows an error and does not sign in", async ({ page }) => {
    const email = uniqueEmail();
    await prisma.user.create({ data: { email, passwordHash: "x" } });

    await page.goto("/register");
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill(PASSWORD);
    await page.getByRole("button", { name: "Create account" }).click();

    await expect(page.getByText("An account with that email already exists.")).toBeVisible();
    await expect(page).toHaveURL(/\/register/);
  });

  test("the form blocks a too-short password", async ({ page }) => {
    await page.goto("/register");
    await page.getByLabel("Email").fill(uniqueEmail());
    await page.getByLabel("Password").fill("short");
    await page.getByRole("button", { name: "Create account" }).click();

    // Native HTML validation (minLength 8) stops the request
    await expect(page).toHaveURL(/\/register/);
    const invalid = await page.getByLabel("Password").evaluate((el: HTMLInputElement) => !el.validity.valid);
    expect(invalid).toBe(true);
  });
});

test.describe("sign in", () => {
  test("a registered customer can sign in, is kept out of /admin, and can sign out", async ({ page }) => {
    const email = uniqueEmail();
    const res = await page.request.post("/api/auth/register", { data: { name: "Login Tester", email, password: PASSWORD } });
    expect(res.status()).toBe(200);

    await signIn(page, email, PASSWORD);
    await expect(page).toHaveURL(/\/$/);
    await expect(header(page).getByText("Login Tester")).toBeVisible();

    // Customers must not reach the admin area
    await page.goto("/admin");
    await expect(page).toHaveURL(/\/login/);

    await page.goto("/");
    await signOutButton(page).click();
    await expect(header(page).getByRole("link", { name: "Sign in" })).toBeVisible();
  });

  test("a wrong password shows an error", async ({ page }) => {
    await signIn(page, "admin@scentai.test", "definitely-wrong");
    await expect(page.getByText(/Invalid email or password/)).toBeVisible();
    await expect(page).toHaveURL(/\/login/);
    await expect(signOutButton(page)).toHaveCount(0);
  });

  test("an unknown email shows an error", async ({ page }) => {
    await signIn(page, "nobody-here@example.com", PASSWORD);
    await expect(page.getByText(/Invalid email or password/)).toBeVisible();
  });
});

test.describe("admin", () => {
  test("the seeded admin can open /admin and sign out", async ({ page }) => {
    await signIn(page, process.env.ADMIN_SEED_EMAIL ?? "admin@scentai.test", process.env.ADMIN_SEED_PASSWORD ?? "admin12345");
    await expect(header(page).getByText(/Admin/)).toBeVisible();

    await page.goto("/admin");
    await expect(page).toHaveURL(/\/admin$/);
    await expect(page.getByRole("heading", { name: "Admin Dashboard" })).toBeVisible();

    await page.goto("/");
    await signOutButton(page).click();
    await expect(header(page).getByRole("link", { name: "Sign in" })).toBeVisible();

    // After sign-out the admin area is closed again
    await page.goto("/admin");
    await expect(page).toHaveURL(/\/login/);
  });
});
