import { expect, test, type Page } from "@playwright/test";
import { prisma } from "../lib/prisma";

/** Long review lists show 5 reviews at a time, with Previous / Next, on user and admin pages. */
const ADMIN_EMAIL = process.env.ADMIN_SEED_EMAIL ?? "admin@scentai.test";
const ADMIN_PASSWORD = process.env.ADMIN_SEED_PASSWORD ?? "admin12345";

let product: { id: string; name: string; slug: string; count: number };

test.beforeAll(async () => {
  const rows = await prisma.product.findMany({
    select: { id: true, name: true, slug: true, _count: { select: { reviews: true } } },
  });
  const p = rows.filter((r) => r._count.reviews > 5).sort((a, b) => a.slug.localeCompare(b.slug))[0];
  product = { id: p.id, name: p.name, slug: p.slug, count: p._count.reviews };
  // A stored analysis, so the Insights page has a review list to page through.
  const reviews = await prisma.review.findMany({ where: { productId: p.id }, select: { id: true } });
  await prisma.productSentiment.upsert({
    where: { productId: p.id },
    update: {},
    create: {
      productId: p.id,
      summary: "Paging test summary.",
      positive: reviews.length,
      negative: 0,
      mixed: 0,
      issues: [],
      reviewAnalyses: reviews.map((r) => ({ reviewId: r.id, sentiment: "positive", keyPoints: [] })),
      reviewCount: reviews.length,
    },
  });
});

test.afterAll(async () => {
  await prisma.productSentiment.deleteMany({ where: { productId: product.id } });
});

async function signInAsAdmin(page: Page, callback: string) {
  await page.goto(`/login?callbackUrl=${callback}`);
  await page.getByLabel("Email").fill(ADMIN_EMAIL);
  await page.getByLabel("Password").fill(ADMIN_PASSWORD);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL((url) => url.pathname === callback);
}

test("a product page shows 5 reviews at a time and pages through the rest", async ({ page }) => {
  await page.goto(`/products/${product.slug}`);
  const section = page.locator("section", { has: page.getByRole("heading", { name: "Customer reviews" }) });
  const cards = section.locator("article");
  await expect(cards).toHaveCount(5);
  const pager = section.getByTestId("pager");
  await expect(pager).toContainText(`Showing 1-5 of ${product.count} reviews`);
  await expect(pager.getByRole("button", { name: /^Previous/ })).toBeDisabled();

  const firstTitle = await cards.first().locator("p.font-medium").textContent();
  await pager.getByRole("button", { name: /^Next/ }).click();
  await expect(cards).toHaveCount(product.count - 5);
  await expect(pager).toContainText(`Showing 6-${product.count} of ${product.count} reviews`);
  await expect(cards.first().locator("p.font-medium")).not.toHaveText(firstTitle ?? "");
  await expect(pager.getByRole("button", { name: /^Next/ })).toBeDisabled();

  await pager.getByRole("button", { name: /^Previous/ }).click();
  await expect(cards).toHaveCount(5);
  await expect(cards.first().locator("p.font-medium")).toHaveText(firstTitle ?? "");
});

test("the customer satisfaction page pages store reviews 5 at a time", async ({ page }) => {
  await page.goto("/reviews");
  const cards = page.getByTestId("store-review");
  await expect(cards).toHaveCount(5);
  await page.getByTestId("pager").getByRole("button", { name: /^Next/ }).click();
  await expect(cards.first()).toBeVisible();
  expect(await cards.count()).toBeGreaterThan(0);
  expect(await cards.count()).toBeLessThanOrEqual(5);
});

test("the admin reviews page shows 5 at a time for each tab", async ({ page }) => {
  await signInAsAdmin(page, "/admin/reviews");
  const rows = page.getByTestId("admin-review");
  await expect(rows).toHaveCount(5);
  const pager = page.getByTestId("pager");
  await expect(pager).toContainText(/Showing 1-5 of \d+ reviews/);
  await expect(pager).toContainText(/Page 1 of \d+/); // many pages: compact "Page x of y"
  // Admin lists are paged by the server: Next is a real link to ?page=2.
  await pager.getByRole("link", { name: /^Next/ }).click();
  await expect(page).toHaveURL(/\/admin\/reviews\?page=2$/);
  await expect(pager).toContainText(/Showing 6-10 of/);
  await expect(rows).toHaveCount(5);
  await page.reload(); // the page number survives a reload (it is in the URL)
  await expect(pager).toContainText(/Showing 6-10 of/);
  await pager.getByRole("link", { name: /^Previous/ }).click();
  await expect(pager).toContainText(/Showing 1-5 of/);
  // a page far past the end shows the last page, not an empty list
  await page.goto("/admin/reviews?page=99999");
  expect(await rows.count()).toBeGreaterThan(0);
  await expect(page.getByTestId("pager")).toContainText(/Showing \d+-\d+ of/);
  await page.goto("/admin/reviews");

  await page.getByRole("link", { name: "Store reviews" }).click();
  await expect(page).toHaveURL(/tab=store/);
  await expect(rows).toHaveCount(5);
  await expect(page.getByTestId("pager")).toContainText(/Showing 1-5 of/); // back on page 1
});

test("the admin Insights review list shows 5 at a time", async ({ page }) => {
  await signInAsAdmin(page, "/admin/insights");
  const row = page.getByTestId("insight-row").filter({ hasText: product.name }).first();
  await row.locator("summary").getByText(product.name).click();
  await expect(row.getByTestId("pager")).toContainText(`Showing 1-5 of ${product.count} reviews`);
  await expect(row.locator("ul.divide-y > li")).toHaveCount(5);
  await row.getByTestId("pager").getByRole("button", { name: /^Next/ }).click();
  await expect(row.locator("ul.divide-y > li")).toHaveCount(product.count - 5);
});
