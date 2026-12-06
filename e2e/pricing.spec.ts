import { expect, test, type Browser, type Page } from "@playwright/test";
import bcrypt from "bcryptjs";
import { prisma } from "../lib/prisma";

/**
 * Task 8 through the real UI: the viewer offer (repeat viewers get a discount), identical
 * prices on every device, and the admin pricing dashboard.
 * The dashboard tests need the Python AI service (the pricing model needs no OpenAI key).
 */
const PREFIX = "e2e-pricing-";
const PASSWORD = "correct-horse-1";
const stamp = Date.now();
const buyerEmail = `${PREFIX}buyer-${stamp}@example.com`;
const strangerEmail = `${PREFIX}stranger-${stamp}@example.com`;
const ADMIN_EMAIL = process.env.ADMIN_SEED_EMAIL ?? "admin@scentai.test";
const ADMIN_PASSWORD = process.env.ADMIN_SEED_PASSWORD ?? "admin12345";
const HOUR = 3_600_000;
const AI_URL = process.env.AI_SERVICE_URL ?? "http://127.0.0.1:8000";
const AI_KEY = process.env.AI_SERVICE_API_KEY ?? "";
/** A visitor who accepted cookies: the pricing tests are about what happens when views are counted. */
const ACCEPTED = {
  cookies: [
    { name: "scentai-consent", value: "accepted", domain: "localhost", path: "/", expires: -1, httpOnly: false, secure: false, sameSite: "Lax" as const },
  ],
  origins: [],
};
test.use({ storageState: ACCEPTED });

let product: { id: string; slug: string; name: string; priceCents: number; stock: number };
let buyerId: string;
let startedAt: Date;
let aiAvailable = false;

const money = (cents: number) => `$${(cents / 100).toLocaleString("en-US", { minimumFractionDigits: 2 })}`;

async function signIn(page: Page, email: string, password = PASSWORD) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).not.toHaveURL(/\/login/);
}

test.beforeAll(async () => {
  startedAt = new Date();
  product = await prisma.product.findFirstOrThrow({
    where: { stock: { gte: 10 }, priceCents: { gte: 10_000 } },
    orderBy: { slug: "asc" },
    select: { id: true, slug: true, name: true, priceCents: true, stock: true },
  });
  const passwordHash = await bcrypt.hash(PASSWORD, 10);
  const buyer = await prisma.user.create({ data: { email: buyerEmail, passwordHash, name: "Bea Buyer" } });
  buyerId = buyer.id;
  await prisma.user.create({ data: { email: strangerEmail, passwordHash, name: "Stan Stranger" } });
  aiAvailable = await fetch(`${AI_URL}/ai/health`, { headers: AI_KEY ? { "X-API-Key": AI_KEY } : {} })
    .then((r) => r.ok)
    .catch(() => false);
});

test.afterAll(async () => {
  const users = { email: { startsWith: PREFIX } };
  await prisma.orderItem.deleteMany({ where: { order: { user: users } } });
  await prisma.order.deleteMany({ where: { user: users } });
  await prisma.productView.deleteMany({ where: { OR: [{ user: users }, { visitorId: { startsWith: PREFIX } }] } });
  // Undo prices the dashboard test changed (oldest change per perfume holds the original price).
  const changes = await prisma.priceChange.findMany({ where: { createdAt: { gte: startedAt } }, orderBy: { createdAt: "asc" } });
  const restored = new Set<string>();
  for (const c of changes) {
    if (restored.has(c.productId)) continue;
    restored.add(c.productId);
    await prisma.product.update({ where: { id: c.productId }, data: { priceCents: c.oldPriceCents } });
  }
  await prisma.priceChange.deleteMany({ where: { createdAt: { gte: startedAt } } });
  await prisma.product.update({ where: { id: product.id }, data: { stock: product.stock, priceCents: product.priceCents } });
  await prisma.user.deleteMany({ where: users });
});

test("a shopper who keeps looking at a perfume gets a labelled discount, in the cart and at checkout", async ({ page }) => {
  // Two earlier looks, today. The third happens in the browser below.
  await prisma.productView.createMany({
    data: [2 * HOUR, 3 * HOUR].map((ago) => ({
      productId: product.id,
      userId: buyerId,
      visitorId: `${PREFIX}seed`,
      device: "desktop",
      createdAt: new Date(Date.now() - ago),
    })),
  });
  await signIn(page, buyerEmail);

  await page.goto(`/products/${product.slug}`);
  const banner = page.getByTestId("viewer-offer");
  await expect(banner).toBeVisible(); // shown right after the third view is recorded
  await expect(banner).toContainText("5% off");
  const discounted = Math.round(product.priceCents * 0.95);
  await expect(page.getByTestId("product-price")).toHaveText(money(discounted));
  await expect(page.getByTestId("product-list-price")).toHaveText(money(product.priceCents));
  expect(await prisma.productView.count({ where: { userId: buyerId, productId: product.id } })).toBe(3);

  await page.getByRole("button", { name: "Add to cart" }).click();
  await page.goto("/cart");
  await expect(page.getByTestId("cart-offer")).toContainText("5% viewer offer");
  await expect(page.getByTestId("cart-subtotal")).toHaveText(money(discounted));

  await page.goto("/checkout");
  await expect(page.getByTestId("checkout-offer")).toBeVisible();
  await page.getByLabel("Street address").fill("1 Test Street");
  await page.getByLabel("City").fill("Town");
  await page.getByLabel("Postal code").fill("12345");
  await page.getByLabel("Country").fill("Land");
  await page.getByRole("button", { name: "Place order" }).click();
  await expect(page).toHaveURL(/\/orders\/.+placed=1/);

  const item = await prisma.orderItem.findFirstOrThrow({ where: { productId: product.id, order: { userId: buyerId } } });
  expect([item.priceCents, item.discountPercent]).toEqual([discounted, 5]);
});

test("another shopper sees the normal price for the same perfume", async ({ page }) => {
  await signIn(page, strangerEmail);
  await page.goto(`/products/${product.slug}`);
  await expect(page.getByTestId("product-price")).toHaveText(money(product.priceCents));
  await expect(page.getByTestId("viewer-offer")).toHaveCount(0);
  await expect(page.getByTestId("product-list-price")).toHaveCount(0);
});

test("the price is the same on a phone and on a computer, and the device is only counted", async ({ browser }) => {
  async function priceOn(b: Browser, options: Parameters<Browser["newContext"]>[0]) {
    const context = await b.newContext({ ...options, storageState: ACCEPTED });
    const page = await context.newPage();
    await page.goto(`/products/${product.slug}`);
    const text = await page.getByTestId("product-price").textContent();
    // the view is recorded after the page loads: wait for it
    await expect.poll(() => prisma.productView.count({ where: { productId: product.id, device: options?.isMobile ? "mobile" : "desktop" } })).toBeGreaterThan(0);
    await context.close();
    return text;
  }
  const phone = await priceOn(browser, {
    isMobile: true,
    hasTouch: true,
    viewport: { width: 390, height: 844 },
    userAgent:
      "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
  });
  const desktop = await priceOn(browser, {
    viewport: { width: 1280, height: 800 },
    userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36",
  });
  expect(phone).toBe(money(product.priceCents));
  expect(desktop).toBe(phone);
});

test.describe("admin pricing dashboard", () => {
  test.skip(() => !aiAvailable, "the Python AI service is not running");

  test("shows suggestions with reasons, applies one, and logs the change", async ({ page }) => {
    test.setTimeout(180_000);
    await signIn(page, ADMIN_EMAIL, ADMIN_PASSWORD);
    await page.goto("/admin/pricing");
    await expect(page.getByRole("heading", { name: "Dynamic pricing" })).toBeVisible({ timeout: 120_000 });
    await expect(page.getByTestId("pricing-note")).toContainText("simulated");
    await expect(page.getByTestId("pricing-model")).toContainText("units/day");
    await expect(page.getByTestId("pricing-devices")).toContainText("does not affect prices");

    const rows = page.getByTestId("pricing-row");
    expect(await rows.count()).toBeGreaterThan(5);

    // Pick the first row that has an Apply button (a changed price).
    const row = rows.filter({ has: page.getByRole("button", { name: /^Apply suggested price/ }) }).first();
    const name = (await row.getByTestId("pricing-name").textContent())!;
    const suggestedText = (await row.getByTestId("pricing-suggested").textContent())!;
    const suggestedCents = Math.round(parseFloat(suggestedText.replace(/[$,]/g, "")) * 100);

    // Expandable reasoning
    await row.locator("summary").getByTestId("pricing-name").click();
    await expect(row.getByText(/Forecast .* units\/day vs/)).toBeVisible();

    const before = await prisma.product.findFirstOrThrow({ where: { name }, select: { id: true, priceCents: true, slug: true } });
    await row.getByRole("button", { name: /^Apply suggested price/ }).click();
    await expect(page.getByText(`${name} is now ${suggestedText}`)).toBeVisible();

    await expect.poll(async () => (await prisma.product.findUniqueOrThrow({ where: { id: before.id } })).priceCents).toBe(suggestedCents);
    const log = await prisma.priceChange.findFirstOrThrow({ where: { productId: before.id }, orderBy: { createdAt: "desc" } });
    expect([log.oldPriceCents, log.newPriceCents, log.source]).toEqual([before.priceCents, suggestedCents, "AI_SUGGESTION"]);
    await expect(page.getByTestId("price-changes")).toContainText(name);

    // Shoppers now see the new price.
    await page.goto(`/products/${before.slug}`);
    await expect(page.getByTestId("product-price")).toHaveText(money(suggestedCents));
  });

  test("retraining shows the new error numbers", async ({ page }) => {
    test.setTimeout(180_000);
    await signIn(page, ADMIN_EMAIL, ADMIN_PASSWORD);
    await page.goto("/admin/pricing");
    await expect(page.getByTestId("pricing-model")).toBeVisible({ timeout: 120_000 });
    await page.getByRole("button", { name: "Retrain model" }).click();
    await expect(page.getByText(/Model retrained\. Average error/)).toBeVisible({ timeout: 120_000 });
  });

  test("the dashboard is for admins only", async ({ page }) => {
    await page.goto("/admin/pricing");
    await expect(page).toHaveURL(/\/login/);
  });
});
