import { expect, test, type Page } from "@playwright/test";

/**
 * Photo upload and "Generate Description with AI" in the admin add-product form.
 * The upload and AI routes are stubbed in the browser, so no file is saved and no OpenAI call
 * is made; the server routes are covered by tests/uploads-api.test.ts and
 * tests/ai-description-api.test.ts.
 */
const ADMIN_EMAIL = process.env.ADMIN_SEED_EMAIL ?? "admin@scentai.test";
const ADMIN_PASSWORD = process.env.ADMIN_SEED_PASSWORD ?? "admin12345";
const PHOTO = {
  name: "bottle.png",
  mimeType: "image/png",
  buffer: Buffer.from("not-a-real-image-but-fine-for-a-stub"),
};
const UPLOADED_URL = "/api/uploads/123e4567-e89b-42d3-a456-426614174000.png";
const AI_RESULT = {
  title: "Paradoxe Intense Eau de Parfum | Prada",
  description: "A radiant floral amber.\n\nWarm and modern.",
  tags: ["prada", "floral", "amber", "women", "evening"],
  name: "Paradoxe Intense",
  brand: "Prada",
  notes: ["Neroli", "Jasmine", "Amber"],
};

async function openNewProductForm(page: Page) {
  await page.goto("/login?callbackUrl=/admin");
  await page.getByLabel("Email").fill(ADMIN_EMAIL);
  await page.getByLabel("Password").fill(ADMIN_PASSWORD);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL((url) => url.pathname === "/admin");
  await page.goto("/admin/products/new");
  await expect(page.getByRole("button", { name: "Generate Description with AI" })).toBeVisible();
}

const stubUpload = (page: Page) =>
  page.route("**/api/admin/uploads", (route) =>
    route.fulfill({ status: 201, json: { url: UPLOADED_URL } }),
  );

test("uploading a photo adds it to the image list", async ({ page }) => {
  await openNewProductForm(page);
  await stubUpload(page);
  await page.getByLabel("Product photos").setInputFiles(PHOTO);
  await expect(page.getByLabel(/Image list/)).toHaveValue(UPLOADED_URL);
});

test("an upload error is shown and nothing is added", async ({ page }) => {
  await openNewProductForm(page);
  await page.route("**/api/admin/uploads", (route) =>
    route.fulfill({ status: 400, json: { error: "The file must be a JPEG, PNG or WebP image." } }),
  );
  await page.getByLabel("Product photos").setInputFiles(PHOTO);
  await expect(page.getByRole("alert").filter({ hasText: "JPEG, PNG or WebP" })).toBeVisible();
  await expect(page.getByLabel(/Image list/)).toHaveValue("");
});

test("AI fills the empty name, brand, notes and description from the photo", async ({ page }) => {
  await openNewProductForm(page);
  await stubUpload(page);
  let sentBody = "";
  await page.route("**/api/admin/ai/description", async (route) => {
    sentBody = route.request().postData() ?? "";
    await new Promise((r) => setTimeout(r, 300)); // lets the loading state show
    await route.fulfill({ json: AI_RESULT });
  });

  await page.getByLabel("Product photos").setInputFiles(PHOTO);
  await expect(page.getByLabel(/Image list/)).toHaveValue(UPLOADED_URL);
  await page.getByRole("button", { name: "Generate Description with AI" }).click();

  await expect(page.getByRole("button", { name: "Generating..." })).toBeDisabled();
  await expect(page.getByLabel("Description", { exact: true })).toHaveValue(/radiant floral amber/);
  await expect(page.getByLabel("Name", { exact: true })).toHaveValue("Paradoxe Intense");
  await expect(page.getByLabel("Brand")).toHaveValue("Prada");
  await expect(page.getByLabel("Fragrance notes (comma separated)")).toHaveValue(
    "Neroli, Jasmine, Amber",
  );
  await expect(page.locator("p", { hasText: "Suggested tags:" })).toContainText("prada, floral");
  expect(sentBody).toContain("specs");

  await page.getByRole("button", { name: "Use as name" }).click();
  await expect(page.getByLabel("Name", { exact: true })).toHaveValue(AI_RESULT.title);
});

test("AI keeps a brand and notes the admin already typed", async ({ page }) => {
  await openNewProductForm(page);
  await stubUpload(page);
  await page.route("**/api/admin/ai/description", (route) => route.fulfill({ json: AI_RESULT }));

  await page.getByLabel("Brand").fill("My Own Brand");
  await page.getByLabel("Fragrance notes (comma separated)").fill("Rose");
  await page.getByLabel("Product photos").setInputFiles(PHOTO);
  await expect(page.getByLabel(/Image list/)).toHaveValue(UPLOADED_URL);
  await page.getByRole("button", { name: "Generate Description with AI" }).click();

  await expect(page.getByLabel("Description", { exact: true })).toHaveValue(/radiant floral amber/);
  await expect(page.getByLabel("Brand")).toHaveValue("My Own Brand");
  await expect(page.getByLabel("Fragrance notes (comma separated)")).toHaveValue("Rose");
  await expect(page.getByLabel("Name", { exact: true })).toHaveValue("Paradoxe Intense");
});

test("AI button asks for a photo first and shows AI errors", async ({ page }) => {
  await openNewProductForm(page);

  await page.getByRole("button", { name: "Generate Description with AI" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Upload a product photo" })).toBeVisible();

  await stubUpload(page);
  await page.route("**/api/admin/ai/description", (route) =>
    route.fulfill({ status: 503, json: { error: "The AI service is not available right now." } }),
  );
  await page.getByLabel("Product photos").setInputFiles(PHOTO);
  await expect(page.getByLabel(/Image list/)).toHaveValue(UPLOADED_URL);
  await page.getByRole("button", { name: "Generate Description with AI" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "not available" })).toBeVisible();
  await expect(page.getByLabel("Description", { exact: true })).toHaveValue("");
});
