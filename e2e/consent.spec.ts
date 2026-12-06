import { expect, test } from "@playwright/test";
import { prisma } from "../lib/prisma";

/**
 * The cookie banner and consent: nothing is tracked until the visitor accepts, declining (or
 * withdrawing later) deletes what was stored, and the choice survives a reload.
 */
// Start as a brand new visitor: no consent cookie.
test.use({ storageState: { cookies: [], origins: [] } });

const PREFIX = "e2e-consent-";
let product: { id: string; slug: string };

test.beforeAll(async () => {
  product = await prisma.product.findFirstOrThrow({ orderBy: { slug: "asc" }, select: { id: true, slug: true } });
});

async function visitorViews(visitorId: string) {
  return prisma.productView.count({ where: { productId: product.id, visitorId } });
}
const sid = async (page: import("@playwright/test").Page) =>
  (await page.context().cookies()).find((c) => c.name === "sid")?.value;

test.afterAll(async () => {
  await prisma.productView.deleteMany({ where: { visitorId: { startsWith: PREFIX } } });
});

test("a new visitor sees the banner, and nothing is tracked while it is open", async ({ page }) => {
  await page.goto(`/products/${product.slug}`);
  const banner = page.getByTestId("cookie-banner");
  await expect(banner).toBeVisible();
  await expect(banner).toContainText("privacy notice");
  // Both choices are equally easy to make
  await expect(banner.getByRole("button", { name: "Accept" })).toBeVisible();
  await expect(banner.getByRole("button", { name: "Decline" })).toBeVisible();
  await page.waitForTimeout(800); // give a wrongly firing tracker time to show itself
  expect(await sid(page)).toBeUndefined(); // no visitor cookie yet
});

test("Accept: the view is counted, the banner goes away and the choice is remembered", async ({ page }) => {
  await page.goto(`/products/${product.slug}`);
  await page.getByTestId("cookie-banner").getByRole("button", { name: "Accept" }).click();
  await expect(page.getByTestId("cookie-banner")).toHaveCount(0);

  // the page being viewed counts straight away
  await expect.poll(() => sid(page)).toMatch(/^[0-9a-f-]{36}$/);
  const id = (await sid(page))!;
  await expect.poll(() => visitorViews(id)).toBe(1);

  await page.reload();
  await expect(page.getByTestId("cookie-banner")).toHaveCount(0); // remembered
  await expect.poll(() => (page.context().cookies().then((c) => c.find((x) => x.name === "scentai-consent")?.value))).toBe("accepted");
});

test("Decline: nothing is stored and no visitor cookie is created", async ({ page }) => {
  await page.goto(`/products/${product.slug}`);
  await page.getByTestId("cookie-banner").getByRole("button", { name: "Decline" }).click();
  await expect(page.getByTestId("cookie-banner")).toHaveCount(0);
  await page.goto(`/products/${product.slug}`);
  await page.waitForTimeout(800);
  expect(await sid(page)).toBeUndefined();
  expect((await page.context().cookies()).find((c) => c.name === "scentai-consent")?.value).toBe("declined");
});

test("Cookie settings in the footer lets the visitor withdraw, which deletes the stored views", async ({ page }) => {
  await page.goto(`/products/${product.slug}`);
  await page.getByTestId("cookie-banner").getByRole("button", { name: "Accept" }).click();
  await expect.poll(() => sid(page)).toBeTruthy();
  const id = (await sid(page))!;
  await expect.poll(() => visitorViews(id)).toBe(1);

  await page.getByRole("button", { name: "Cookie settings" }).click();
  const banner = page.getByTestId("cookie-banner");
  await expect(banner).toBeVisible();
  await expect(banner).toContainText("Declining deletes the views stored for you");
  await banner.getByRole("button", { name: "Decline" }).click();

  await expect(page.getByTestId("cookie-banner")).toHaveCount(0);
  await expect.poll(() => visitorViews(id)).toBe(0); // the views are gone
  await expect.poll(() => sid(page)).toBeUndefined(); // and so is the visitor cookie
});

test("the privacy notice explains what is stored, and is linked from the banner and footer", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("cookie-banner").getByRole("link", { name: "privacy notice" }).click();
  await expect(page).toHaveURL(/\/privacy$/);
  await expect(page.getByRole("heading", { name: "Privacy notice" })).toBeVisible();
  await expect(page.getByText("your IP address", { exact: false }).first()).toBeVisible();
  await expect(page.getByRole("link", { name: "Privacy", exact: true })).toBeVisible(); // footer link
});
