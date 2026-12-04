import { expect, test, type Page } from "@playwright/test";

/**
 * The home page hero: a rotating carousel where every bottle's price and details
 * stay locked until THAT bottle is clicked.
 */

// Auto-rotation is switched off by the app for users who prefer reduced motion,
// which keeps these tests deterministic. One test below turns it back on.
test.use({ reducedMotion: "reduce" });

const FIRST = "Oudh Royale"; // position 0 in the seeded FeaturedProduct table
const SECOND = "Rose Éternelle";

const carousel = (page: Page) => page.getByRole("group", { name: "Featured perfumes" });
const heroName = (page: Page) => page.locator("h1");
const lockedNote = (page: Page) => page.getByText("Price & details are locked");
const addToCart = (page: Page) => page.getByRole("button", { name: "Add to cart" });

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await expect(carousel(page)).toBeVisible();
});

test("starts with the first perfume and everything locked", async ({ page }) => {
  await expect(heroName(page)).toHaveText(FIRST);
  await expect(lockedNote(page)).toBeVisible();
  await expect(page.getByRole("button", { name: `Press the ${FIRST} bottle to unlock its price and details` })).toBeVisible();
  // The locked panel is inert, so the buy button is not reachable by keyboard or screen reader.
  await expect(addToCart(page)).toHaveCount(0);
  await expect(page.locator("[inert]")).toHaveCount(1);
});

test("pressing the front bottle unlocks its price and details", async ({ page }) => {
  await page.getByRole("button", { name: `Press the ${FIRST} bottle to unlock its price and details` }).click();

  await expect(lockedNote(page)).toBeHidden();
  await expect(page.locator("[inert]")).toHaveCount(0);
  await expect(page.getByText("$210.00")).toBeVisible();
  await expect(addToCart(page)).toBeEnabled();
  await expect(page.getByRole("link", { name: /Full details/ })).toHaveAttribute("href", "/products/oudh-royale");
  // The hint changes once unlocked
  await expect(page.getByText("Press again for another spritz")).toBeVisible();
});

test("only the clicked bottle is unlocked; the others stay locked", async ({ page }) => {
  await page.getByRole("button", { name: `Press the ${FIRST} bottle to unlock its price and details` }).click();
  await expect(lockedNote(page)).toBeHidden();

  // Move to the next perfume with the arrow: it must still be locked.
  await page.getByRole("button", { name: "Next perfume" }).click();
  await expect(heroName(page)).toHaveText(SECOND);
  await expect(lockedNote(page)).toBeVisible();
  await expect(addToCart(page)).toHaveCount(0);

  // Going back, the first one is still unlocked (the unlock is remembered per bottle).
  await page.getByRole("button", { name: "Previous perfume" }).click();
  await expect(heroName(page)).toHaveText(FIRST);
  await expect(lockedNote(page)).toBeHidden();
  await expect(addToCart(page)).toBeEnabled();
});

test("clicking a side bottle brings it to the front and unlocks it", async ({ page }) => {
  await page.getByRole("button", { name: `Press the ${SECOND} bottle to unlock its price and details` }).click();

  await expect(heroName(page)).toHaveText(SECOND);
  await expect(lockedNote(page)).toBeHidden();
  await expect(page.getByText("$129.00")).toBeVisible();
});

test("arrows and dots navigate; the arrows wrap around", async ({ page }) => {
  await page.getByRole("button", { name: "Previous perfume" }).click();
  await expect(heroName(page)).toHaveText("Amber Nights"); // wrapped to the last perfume

  await page.getByRole("button", { name: "Show Sea Salt Air" }).click();
  await expect(heroName(page)).toHaveText("Sea Salt Air");
  await expect(lockedNote(page)).toBeVisible(); // navigating does not unlock
});

test("Add to cart from the hero updates the header cart and survives a reload", async ({ page }) => {
  await page.getByRole("button", { name: `Press the ${FIRST} bottle to unlock its price and details` }).click();
  await addToCart(page).click();

  await expect(page.getByRole("link", { name: "Cart, 1 items" })).toBeVisible();
  await page.reload();
  // Persisted in localStorage and re-loaded after mount (no hydration mismatch)
  await expect(page.getByRole("link", { name: "Cart, 1 items" })).toBeVisible();
});

test.describe("auto rotation", () => {
  test.use({ reducedMotion: "no-preference" });

  test("rotates by itself when the visitor is idle", async ({ page }) => {
    await page.goto("/");
    await page.mouse.move(2, 2); // keep the pointer off the hero (hovering pauses rotation)
    await expect(heroName(page)).toHaveText(FIRST);
    await expect(heroName(page)).not.toHaveText(FIRST, { timeout: 12_000 });
  });
});
