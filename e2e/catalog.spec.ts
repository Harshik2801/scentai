import { expect, test, type Page } from "@playwright/test";

const cards = (page: Page) => page.locator('a[href^="/products/"]');
const prices = async (page: Page) =>
  (await cards(page).getByText(/^\$\d/).allTextContents()).map((t) => Number(t.replace(/[$,]/g, "")));

test.describe("home page", () => {
  test("shows six colour tiles that link to the category pages", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "Choose your fragrance family" })).toBeVisible();
    for (const slug of ["floral", "woody", "oriental", "fresh", "citrus", "all"]) {
      await expect(page.locator(`a[href="/category/${slug}"]`).first()).toBeVisible();
    }
    // The home page no longer lists every perfume. The only /products/ link left is the
    // hero's "Full details" button.
    await expect(cards(page).filter({ hasNotText: "Full details" })).toHaveCount(0);
  });

  test("opening a tile navigates to the category page", async ({ page }) => {
    await page.goto("/");
    await page.locator('a[href="/category/woody"]').first().click();
    await expect(page).toHaveURL(/\/category\/woody$/);
    await expect(page.getByRole("heading", { level: 1, name: "Woody" })).toBeVisible();
    await expect(cards(page)).toHaveCount(5);
  });
});

test.describe("colour themes", () => {
  const primary = (page: Page) =>
    page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--primary").trim());

  test("each fragrance family re-colours the whole site", async ({ page }) => {
    const family = new Map<string, string>();
    for (const slug of ["floral", "woody", "oriental", "fresh", "citrus"]) {
      await page.goto(`/category/${slug}`);
      family.set(slug, await primary(page));
    }
    await page.goto("/");
    const home = await primary(page);

    // The five families each have their own colour, all different from each other and from the home palette.
    expect(new Set([...family.values(), home]).size).toBe(6);
    expect(family.get("woody")).not.toBe("");

    // "Browse all perfumes" intentionally keeps the default site palette.
    await page.goto("/category/all");
    expect(await primary(page)).toBe(home);
  });

  test("a product page keeps its family's colour", async ({ page }) => {
    await page.goto("/category/woody");
    const woody = await primary(page);
    await page.goto("/products/oudh-royale"); // a woody perfume
    expect(await primary(page)).toBe(woody);
  });
});

test.describe("filters on a category page", () => {
  test("Browse all lists all 24 perfumes", async ({ page }) => {
    await page.goto("/category/all");
    await expect(cards(page)).toHaveCount(24);
  });

  test("search updates the URL and results, and does not fill the Back button", async ({ page }) => {
    await page.goto("/");
    await page.locator('a[href="/category/all"]').first().click();
    await expect(page).toHaveURL(/\/category\/all$/);

    await page.getByLabel("Search").pressSequentially("oudh", { delay: 60 });
    await expect(page).toHaveURL(/[?&]q=oudh/);
    await expect(cards(page)).toHaveCount(1);
    await expect(cards(page).first()).toHaveAttribute("href", "/products/oudh-royale");

    // router.replace + debounce: one history entry, so Back returns straight to the home page.
    await page.goBack();
    await expect(page).toHaveURL(/\/$/);
  });

  test("search with no match shows an empty state", async ({ page }) => {
    await page.goto("/category/all?q=zzzzzz");
    await expect(page.getByText("No fragrances match your filters")).toBeVisible();
    await expect(cards(page)).toHaveCount(0);
  });

  test("sort by price ascending and descending", async ({ page }) => {
    await page.goto("/category/all");
    await page.getByLabel("Sort by").selectOption({ label: "Price: Low to High" });
    await expect(page).toHaveURL(/sort=price-asc/);
    await expect.poll(async () => {
      const p = await prices(page);
      return p.length === 24 && p.every((v, i) => i === 0 || p[i - 1] <= v);
    }).toBe(true);

    await page.getByLabel("Sort by").selectOption({ label: "Price: High to Low" });
    await expect(page).toHaveURL(/sort=price-desc/);
    await expect.poll(async () => {
      const p = await prices(page);
      return p.length === 24 && p.every((v, i) => i === 0 || p[i - 1] >= v);
    }).toBe(true);
  });

  test("price range filter", async ({ page }) => {
    await page.goto("/category/all");
    await page.getByLabel("Minimum price").fill("100");
    await page.getByLabel("Minimum price").blur();
    await page.getByLabel("Maximum price").fill("130");
    await page.getByLabel("Maximum price").blur();

    await expect(page).toHaveURL(/min=100/);
    await expect(page).toHaveURL(/max=130/);
    await expect.poll(async () => {
      const p = await prices(page);
      return p.length > 0 && p.length < 24 && p.every((v) => v >= 100 && v <= 130);
    }).toBe(true);
  });

  test("the category dropdown narrows 'Browse all' to one family", async ({ page }) => {
    await page.goto("/category/all");
    await page.getByLabel("Category").selectOption({ label: "Fresh" });
    await expect(page).toHaveURL(/category=fresh/);
    await expect(cards(page)).toHaveCount(5);
    await expect(page.getByText("Sea Salt Air")).toBeVisible();

    // choosing "All categories" again restores the full list
    await page.getByLabel("Category").selectOption({ label: "All categories" });
    await expect(cards(page)).toHaveCount(24);
  });

  test("a bad filter value in the URL is ignored instead of breaking the page", async ({ page }) => {
    const res = await page.goto("/category/woody?min=abc&sort=cheapest");
    expect(res?.status()).toBe(200);
    await expect(cards(page)).toHaveCount(5);
  });
});

test.describe("product page", () => {
  test("shows details, gallery, reviews and a back link", async ({ page }) => {
    await page.goto("/products/oudh-royale");
    await expect(page.getByRole("heading", { level: 1, name: "Oudh Royale" })).toBeVisible();
    await expect(page.getByText("$210.00")).toBeVisible();
    await expect(page.getByText("Fragrance notes")).toBeVisible();
    await expect(page.getByText("Customer reviews")).toBeVisible();
    // Reviews show 5 at a time: the seeded review by Karim N. is on a later page.
    await expect(page.locator("article")).toHaveCount(5);
    for (let i = 0; i < 5 && (await page.getByText("Karim N.").count()) === 0; i++) {
      await page.getByTestId("pager").getByRole("button", { name: /^Next/ }).click();
    }
    await expect(page.getByText("Karim N.")).toBeVisible();
    await expect(page.getByRole("link", { name: /Woody perfumes/ })).toHaveAttribute("href", "/category/woody");
  });

  test("gallery thumbnails switch the main image", async ({ page }) => {
    await page.goto("/products/oudh-royale");
    const main = page.locator(".aspect-square > img").first();
    await expect(main).toHaveAttribute("src", /oudh-royale-1/);
    await page.getByRole("button", { name: "View image 2" }).click();
    await expect(main).toHaveAttribute("src", /oudh-royale-2/);
  });

  test("Add to cart updates the header and persists across navigation", async ({ page }) => {
    await page.goto("/products/oudh-royale");
    await page.getByRole("button", { name: "Add to cart" }).click();
    await expect(page.getByRole("link", { name: "Cart, 1 items" })).toBeVisible();

    await page.getByRole("button", { name: "Add to cart" }).click();
    await expect(page.getByRole("link", { name: "Cart, 2 items" })).toBeVisible();

    await page.goto("/category/fresh");
    await expect(page.getByRole("link", { name: "Cart, 2 items" })).toBeVisible();
  });

  test("an unknown product returns 404", async ({ page }) => {
    const res = await page.goto("/products/does-not-exist");
    expect(res?.status()).toBe(404);
  });

  test("an unknown category returns 404", async ({ page }) => {
    const res = await page.goto("/category/does-not-exist");
    expect(res?.status()).toBe(404);
  });
});
