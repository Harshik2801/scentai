import { expect, test, type Page } from "@playwright/test";
import { prisma } from "../lib/prisma";

/**
 * Review sentiment analysis (Task 7) through the real UI. The analysis rows are written
 * straight into the test database (so no OpenAI call is made); the AI route itself is covered
 * by tests/sentiment-api.test.ts and the Python tests.
 */
const ADMIN_EMAIL = process.env.ADMIN_SEED_EMAIL ?? "admin@scentai.test";
const ADMIN_PASSWORD = process.env.ADMIN_SEED_PASSWORD ?? "admin12345";
const SUMMARY = "E2E summary: shoppers love the scent but often say it fades too quickly.";

let analysed: { id: string; name: string; slug: string; reviews: { id: string }[] };
let plain: { name: string; slug: string };
let reviewIds: string[];

test.beforeAll(async () => {
  const products = await prisma.product.findMany({
    where: { reviews: { some: {} } },
    orderBy: { slug: "asc" },
    take: 2,
    select: { id: true, name: true, slug: true, reviews: { select: { id: true } } },
  });
  analysed = products[0];
  plain = products[1];
  reviewIds = analysed.reviews.map((r) => r.id);
  const half = Math.ceil(reviewIds.length / 2);
  await prisma.productSentiment.upsert({
    where: { productId: analysed.id },
    update: {},
    create: {
      productId: analysed.id,
      summary: SUMMARY,
      positive: half,
      negative: reviewIds.length - half,
      mixed: 0,
      issues: [
        { issue: "longevity", count: 2, sentiment: "negative" },
        { issue: "scent", count: 3, sentiment: "positive" },
      ],
      reviewAnalyses: reviewIds.map((reviewId, i) => ({
        reviewId,
        sentiment: i < half ? "positive" : "negative",
        keyPoints: [`e2e key point ${i + 1}`],
      })),
      reviewCount: reviewIds.length,
    },
  });
});

test.afterAll(async () => {
  await prisma.productSentiment.deleteMany({ where: { productId: analysed.id } });
});

async function signInAsAdmin(page: Page) {
  await page.goto("/login?callbackUrl=/admin/insights");
  await page.getByLabel("Email").fill(ADMIN_EMAIL);
  await page.getByLabel("Password").fill(ADMIN_PASSWORD);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL((url) => url.pathname === "/admin/insights");
}

test("anyone sees the AI review summary on a product page that has one", async ({ page }) => {
  await page.goto(`/products/${analysed.slug}`);
  const card = page.getByTestId("sentiment-summary");
  await expect(card).toBeVisible();
  await expect(card).toContainText(SUMMARY);
  await expect(card.getByRole("heading", { name: "What customers say" })).toBeVisible();
  await expect(card.getByRole("img", { name: /positive, 0 mixed, \d+ negative/ })).toBeVisible();
  await expect(card).toContainText("Often praised");
  await expect(card).toContainText("scent (3)");
  await expect(card).toContainText("Common concerns");
  await expect(card).toContainText("longevity (2)");
});

test("a product page without an analysis shows no summary box", async ({ page }) => {
  await page.goto(`/products/${plain.slug}`);
  await expect(page.getByRole("heading", { name: plain.name })).toBeVisible();
  await expect(page.getByTestId("sentiment-summary")).toHaveCount(0);
});

test("the Insights page is for admins only", async ({ page }) => {
  await page.goto("/admin/insights");
  await expect(page).toHaveURL(/\/login/);
});

test("admin Insights shows coverage, themes and per-review analysis", async ({ page }) => {
  await signInAsAdmin(page);
  await expect(page.getByRole("heading", { name: "Review insights" })).toBeVisible();
  await expect(page.getByTestId("insights-coverage")).toContainText(/^\s*[1-9]\d* \/ \d+/);
  await expect(page.getByRole("heading", { name: "Most mentioned themes" })).toBeVisible();

  const row = page.getByTestId("insight-row").filter({ hasText: analysed.name }).first();
  await expect(row).toBeVisible();
  await row.locator("summary").getByText(analysed.name).click(); // expand
  await expect(row).toContainText(SUMMARY);
  // Only the newest 5 reviews are listed; any of the e2e key points proves the join works.
  await expect(row.getByText(/e2e key point \d/).first()).toBeVisible();
  await expect(row).toContainText(/positive|negative/);

  // Analysed perfumes come before the ones that were never analysed.
  const names = await page.getByTestId("insight-row").locator("summary p.font-medium").allTextContents();
  const unanalysed = await page
    .getByTestId("insight-row")
    .filter({ hasText: "Not analysed" })
    .first()
    .locator("summary p.font-medium")
    .textContent();
  expect(names.indexOf(analysed.name)).toBeLessThan(names.indexOf(unanalysed ?? ""));
});

test("Analyse button reports success and AI errors", async ({ page }) => {
  await signInAsAdmin(page);
  const button = (name: string) => page.getByRole("button", { name: `Re-analyse reviews of ${name}` });

  await page.route("**/api/admin/sentiment", (route) =>
    route.fulfill({ status: 503, json: { error: "The AI service is not available right now." } }),
  );
  await button(analysed.name).click();
  await expect(page.getByText("The AI service is not available right now.")).toBeVisible();

  await page.unroute("**/api/admin/sentiment");
  await page.route("**/api/admin/sentiment", (route) => route.fulfill({ json: { sentiment: {} } }));
  await button(analysed.name).click();
  await expect(page.getByText(`Analysed reviews of ${analysed.name}`)).toBeVisible();
});
