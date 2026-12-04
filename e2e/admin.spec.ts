import { expect, test, type Page } from "@playwright/test";
import { prisma } from "../lib/prisma";

/** Admin panel (Task 4) through the real UI, signed in as the seeded admin. */

const PREFIX = "e2e-admin-";
const stamp = Date.now();
const ADMIN_EMAIL = process.env.ADMIN_SEED_EMAIL ?? "admin@scentai.test";
const ADMIN_PASSWORD = process.env.ADMIN_SEED_PASSWORD ?? "admin12345";

let customerId: string;
let product: { id: string; name: string; stock: number; rating: number };
let originalFeatured: { id: string; position: number }[];

async function signInAsAdmin(page: Page) {
  await page.goto("/login?callbackUrl=/admin");
  await page.getByLabel("Email").fill(ADMIN_EMAIL);
  await page.getByLabel("Password").fill(ADMIN_PASSWORD);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  // Check the path, not the whole URL: "/login?callbackUrl=/admin" also ends in "/admin".
  await expect(page).toHaveURL((url) => url.pathname === "/admin");
  await expect(page.getByRole("heading", { name: "Admin Dashboard" })).toBeVisible();
}

async function makeOrder() {
  return prisma.order.create({
    data: {
      userId: customerId,
      status: "PAID",
      totalCents: 200,
      shipName: "Ada Admin-Test",
      shipLine1: "1 Test Street",
      shipCity: "Town",
      shipPostalCode: "12345",
      shipCountry: "Land",
      items: { create: { productId: product.id, quantity: 2, priceCents: 100 } },
    },
  });
}

test.beforeAll(async () => {
  const customer = await prisma.user.create({
    data: { email: `${PREFIX}customer-${stamp}@example.com`, passwordHash: "x", name: "Ada" },
  });
  customerId = customer.id;
  product = await prisma.product.findFirstOrThrow({
    where: { stock: { gte: 5 } },
    orderBy: { slug: "desc" },
    select: { id: true, name: true, stock: true, rating: true },
  });
  originalFeatured = await prisma.featuredProduct.findMany({ select: { id: true, position: true } });
});

test.afterAll(async () => {
  await prisma.order.deleteMany({ where: { userId: customerId } });
  await prisma.user.deleteMany({ where: { email: { startsWith: PREFIX } } });
  await prisma.product.deleteMany({ where: { slug: { startsWith: PREFIX } } });
  await prisma.category.deleteMany({ where: { slug: { startsWith: PREFIX } } });
  await prisma.gender.deleteMany({ where: { slug: { startsWith: PREFIX } } });
  await prisma.featuredTag.deleteMany({ where: { slug: { startsWith: "E2E_TAG" } } });
  await prisma.review.deleteMany({ where: { title: { startsWith: PREFIX } } });
  await prisma.product.update({
    where: { id: product.id },
    data: { stock: product.stock, rating: product.rating },
  });
  await prisma.featuredProduct.deleteMany({
    where: { id: { notIn: originalFeatured.map((f) => f.id) } },
  });
  for (const f of originalFeatured) {
    await prisma.featuredProduct.update({ where: { id: f.id }, data: { position: f.position } });
  }
  await prisma.$disconnect();
});

test.beforeEach(async ({ page }) => {
  // window.confirm() dialogs (delete, cancel) are accepted.
  page.on("dialog", (d) => d.accept());
  await signInAsAdmin(page);
});

test("dashboard shows the totals and the sidebar opens every section", async ({ page }) => {
  await expect(page.getByRole("heading", { name: "Admin Dashboard" })).toBeVisible();
  await expect(page.getByText("Revenue (paid orders)")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Orders by status" })).toBeVisible();
  await expect(page.getByRole("heading", { name: /Low stock/ })).toBeVisible();

  const nav = page.getByRole("navigation", { name: "Admin" });
  for (const [link, heading] of [
    ["Products", "Products"],
    ["Orders", "Orders"],
    ["Reviews", "Reviews"],
    ["Featured", "Featured perfumes"],
    ["Lists", "Dropdown lists"],
    ["Dashboard", "Admin Dashboard"],
  ]) {
    await nav.getByRole("link", { name: link }).click();
    await expect(page.getByRole("heading", { name: heading, exact: true })).toBeVisible();
  }
});

test("create a perfume, see it in the store, change its stock, then delete it", async ({
  page,
}) => {
  const slug = `${PREFIX}${stamp}`;
  const name = `E2E Admin Musk ${stamp}`;

  await page.goto("/admin/products");
  await page.getByRole("link", { name: "New perfume" }).click();
  await page.getByLabel("Name", { exact: true }).fill(name);
  await page.getByLabel("Slug (URL)").fill(slug);
  await page.getByLabel("Brand").fill("Test House");
  await page.getByLabel("Category", { exact: true }).selectOption({ label: "Woody" });
  await page.getByLabel("Size (ml)").fill("75");
  await page.getByLabel("Price ($)").fill("120.50");
  await page.getByLabel("Cost ($)").fill("40");
  await page.getByLabel("Stock", { exact: true }).fill("9");
  await page.getByLabel(/Fragrance notes/).fill("Musk, Cedar, Amber");
  await page.getByLabel("Description").fill("A perfume created by the admin browser test.");
  await page.getByLabel(/Image URLs/).fill("https://picsum.photos/seed/e2e-admin/800/1000");
  await page.getByRole("button", { name: "Create perfume" }).click();

  await expect(page).toHaveURL(/\/admin\/products$/);
  const row = await prisma.product.findUniqueOrThrow({ where: { slug } });
  expect(row).toMatchObject({ name, priceCents: 12050, costCents: 4000, stock: 9, sizeMl: 75 });
  expect(row.notes).toEqual(["Musk", "Cedar", "Amber"]);

  // It is live in the storefront.
  await page.goto(`/products/${slug}`);
  await expect(page.getByRole("heading", { name })).toBeVisible();
  await expect(page.getByText("$120.50")).toBeVisible();

  // Quick stock edit from the list.
  await page.goto(`/admin/products?q=${slug}`);
  await expect(page.getByTestId("admin-product-row")).toHaveCount(1);
  await page.getByLabel(`Stock for ${name}`).fill("3");
  await page.getByTestId("admin-product-row").getByRole("button", { name: "Save" }).click();
  await expect(page.getByText(`Stock for ${name} set to 3`)).toBeVisible();
  await expect.poll(async () => (await prisma.product.findUnique({ where: { slug } }))?.stock).toBe(3);

  // Delete it (never ordered, so allowed).
  await page.getByRole("link", { name: `Edit ${name}` }).click();
  await page.getByRole("button", { name: "Delete perfume" }).click();
  await expect(page).toHaveURL(/\/admin\/products$/);
  await expect.poll(() => prisma.product.findUnique({ where: { slug } })).toBeNull();
});

test("a perfume with orders cannot be deleted", async ({ page }) => {
  await makeOrder();
  await page.goto(`/admin/products/${product.id}`);
  await expect(page.getByText(/cannot be deleted/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Delete perfume" })).toHaveCount(0);
});

test("ship an order, and cancel another one, which puts the stock back", async ({ page }) => {
  const shipped = await makeOrder();
  await page.goto(`/admin/orders/${shipped.id}`);
  await expect(page.getByText("Ada Admin-Test")).toBeVisible();
  await page.getByRole("button", { name: "Mark as shipped" }).click();
  await expect(page.getByTestId("admin-order-status")).toHaveText("SHIPPED");
  // Shipped orders can only be delivered now.
  await expect(page.getByRole("button", { name: "Cancel order" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Mark as delivered" })).toBeVisible();

  const cancelled = await makeOrder();
  const before = (await prisma.product.findUniqueOrThrow({ where: { id: product.id } })).stock;
  await page.goto(`/admin/orders/${cancelled.id}`);
  await page.getByRole("button", { name: "Cancel order" }).click();
  await expect(page.getByTestId("admin-order-status")).toHaveText("CANCELLED");
  await expect(page.getByText("This order is final.")).toBeVisible();
  expect((await prisma.product.findUniqueOrThrow({ where: { id: product.id } })).stock).toBe(
    before + 2,
  );

  // The status filter on the list.
  await page.goto("/admin/orders?status=CANCELLED");
  await expect(page.getByRole("link", { name: cancelled.id.slice(-8).toUpperCase() })).toBeVisible();
  await expect(page.getByRole("link", { name: shipped.id.slice(-8).toUpperCase() })).toHaveCount(0);
});

test("delete an inappropriate perfume review", async ({ page }) => {
  const title = `${PREFIX}spam ${stamp}`;
  const review = await prisma.review.create({
    data: { productId: product.id, rating: 1, title, body: "Buy cheap followers at spam.example" },
  });
  await page.goto("/admin/reviews");
  await page.getByRole("button", { name: `Delete review ${title}` }).click();
  await expect(page.getByText("Review deleted")).toBeVisible();
  await expect(page.getByText(title)).toHaveCount(0);
  expect(await prisma.review.findUnique({ where: { id: review.id } })).toBeNull();

  await page.getByRole("link", { name: "Store reviews" }).click();
  await expect(page.getByTestId("admin-review").first()).toBeVisible();
});

test("add a perfume to the home page carousel, then remove it", async ({ page }) => {
  await page.goto("/admin/featured");
  await expect(page.getByTestId("featured-row")).toHaveCount(originalFeatured.length);
  const pick = await page.getByLabel("Perfume", { exact: true }).locator("option").first().textContent();
  await page.getByRole("button", { name: "Add to carousel" }).click();
  await expect(page.getByTestId("featured-row")).toHaveCount(originalFeatured.length + 1);
  await expect(page.getByTestId("featured-row").last()).toContainText(pick!);

  // It shows up on the home page too.
  await page.goto("/");
  // Names stay hidden until a bottle is unlocked, but every perfume gets a dot.
  await expect(page.getByRole("button", { name: `Show ${pick}` })).toBeVisible();

  await page.goto("/admin/featured");
  await page.getByRole("button", { name: `Remove ${pick}` }).click();
  await expect(page.getByTestId("featured-row")).toHaveCount(originalFeatured.length);
});

test("add a new category and gender straight from the perfume form's dropdowns", async ({
  page,
}) => {
  const category = `${PREFIX}Gourmand ${stamp}`;
  const gender = `${PREFIX}Kids ${stamp}`;
  const slug = `${PREFIX}form-${stamp}`;

  await page.goto("/admin/products/new");
  await page.getByRole("button", { name: "Add new category" }).click();
  await page.getByLabel("New category name").fill(category);
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByText(`Added category "${category}"`)).toBeVisible();
  // The new option is selected right away.
  const categorySelect = page.getByLabel("Category", { exact: true });
  await expect(categorySelect.locator("option:checked")).toHaveText(category);

  await page.getByRole("button", { name: "Add new gender" }).click();
  await page.getByLabel("New gender name").fill(gender);
  await page.getByLabel("New gender name").press("Enter");
  await expect(page.getByLabel("Gender", { exact: true }).locator("option:checked")).toHaveText(gender);

  await page.getByLabel("Name", { exact: true }).fill("Dropdown Test");
  await page.getByLabel("Slug (URL)").fill(slug);
  await page.getByLabel("Brand").fill("Test House");
  await page.getByLabel("Price ($)").fill("55");
  await page.getByLabel(/Fragrance notes/).fill("Caramel, Vanilla");
  await page.getByLabel("Description").fill("Saved with a category and gender added from the form.");
  await page.getByLabel(/Image URLs/).fill("https://picsum.photos/seed/e2e-dropdown/800/1000");
  await page.getByRole("button", { name: "Create perfume" }).click();
  await expect(page).toHaveURL(/\/admin\/products$/);

  const row = await prisma.product.findUniqueOrThrow({
    where: { slug },
    include: { category: true, genderOption: true },
  });
  expect(row.category.name).toBe(category);
  expect(row.genderOption.name).toBe(gender);

  // The new family has a working store page and shows the gender's name.
  await page.goto(`/category/${row.category.slug}`);
  await expect(page.getByRole("heading", { name: category, level: 1 })).toBeVisible();
  await page.goto(`/products/${slug}`);
  await expect(page.getByText(gender)).toBeVisible();
});

test("the Lists page renames options and only deletes unused ones", async ({ page }) => {
  await page.goto("/admin/lists");
  const tagName = `E2E Tag ${stamp}`;
  const tags = page.getByRole("region", { name: "Carousel tags" });
  await tags.getByLabel("New carousel tags name").fill(tagName);
  await tags.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByText(`Added "${tagName}"`)).toBeVisible();

  await page.getByLabel(`Name of ${tagName}`).fill(`${tagName} Hot`);
  await tags.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText(`Renamed to "${tagName} Hot"`)).toBeVisible();
  const key = (await prisma.featuredTag.findFirstOrThrow({ where: { name: `${tagName} Hot` } })).slug;

  // "Floral" is used by perfumes, so its delete button is disabled.
  await expect(page.getByRole("button", { name: "Delete Floral" })).toBeDisabled();

  await page.getByRole("button", { name: `Delete ${tagName} Hot` }).click();
  await expect(page.getByText(`Deleted "${tagName} Hot"`)).toBeVisible();
  expect(await prisma.featuredTag.findUnique({ where: { slug: key } })).toBeNull();
});