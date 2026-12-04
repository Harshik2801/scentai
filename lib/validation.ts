import { z } from "zod";
import { isUploadUrl } from "@/lib/upload-url";

/**
 * Input validation at the trust boundary. Everything that arrives from the
 * outside (query strings, request bodies) is parsed here before use.
 */

/** Treat "" like "not provided" so `?category=` does not fail validation. */
const blankToUndefined = <T extends z.ZodType>(schema: T) =>
  z.preprocess((v) => (v === "" || v == null ? undefined : v), schema);

export const productQuerySchema = z
  .object({
    q: blankToUndefined(z.string().trim().max(100).optional()),
    category: blankToUndefined(
      z.string().regex(/^[a-z0-9-]+$/, "invalid category").max(50).optional(),
    ),
    sort: blankToUndefined(
      z.enum(["newest", "price-asc", "price-desc", "rating"]).default("newest"),
    ),
    min: blankToUndefined(z.coerce.number().finite().nonnegative().optional()),
    max: blankToUndefined(z.coerce.number().finite().nonnegative().optional()),
  })
  .refine((d) => d.min == null || d.max == null || d.min <= d.max, {
    message: "min must be less than or equal to max",
    path: ["min"],
  });

export type ValidProductQuery = z.infer<typeof productQuerySchema>;

type RawParams = Record<string, string | string[] | undefined>;

/** Keep the first value when a parameter is repeated (?q=a&q=b). */
function firstValues(input: RawParams): Record<string, string | undefined> {
  const out: Record<string, string | undefined> = {};
  for (const [k, v] of Object.entries(input)) out[k] = Array.isArray(v) ? v[0] : v;
  return out;
}

/** Strict parse for the API: returns the zod result so callers can answer 400. */
export function parseProductQuery(input: RawParams) {
  return productQuerySchema.safeParse(firstValues(input));
}

/** Lenient parse for pages: bad filters are ignored instead of breaking the page. */
export function parseProductQueryOrDefault(input: RawParams): ValidProductQuery {
  const parsed = parseProductQuery(input);
  return parsed.success ? parsed.data : { sort: "newest" };
}

export const registerSchema = z.object({
  name: z.string().trim().max(80).optional(),
  email: z.string().trim().toLowerCase().email().max(254),
  // bcrypt only uses the first 72 bytes, so longer passwords add no strength.
  password: z.string().min(8, "Password must be at least 8 characters.").max(72),
});

/** Checkout body. Only product ids and quantities are accepted: prices come from the database. */
export const checkoutSchema = z.object({
  items: z
    .array(
      z.object({
        productId: z.string().min(1).max(50),
        quantity: z.number().int().min(1).max(20),
      }),
    )
    .min(1, "Your cart is empty.")
    .max(50),
  // The total the shopper saw on screen. When given, the server refuses to charge a different
  // amount (a price or offer changed in the meantime) and returns the new total instead.
  expectedTotalCents: z.number().int().min(0).max(100_000_000).optional(),
  shipping: z.object({
    name: z.string().trim().min(2, "Enter the recipient name.").max(80),
    line1: z.string().trim().min(3, "Enter the street address.").max(120),
    city: z.string().trim().min(2, "Enter the city.").max(60),
    postalCode: z.string().trim().min(3, "Enter the postal code.").max(12),
    country: z.string().trim().min(2, "Enter the country.").max(56),
  }),
});

export type CheckoutInput = z.infer<typeof checkoutSchema>;

export const reviewSchema = z.object({
  rating: z.number().int().min(1, "Pick a rating.").max(5),
  title: z.string().trim().min(3, "The title needs at least 3 characters.").max(80),
  body: z.string().trim().min(10, "The review needs at least 10 characters.").max(2000),
});

export type ReviewInput = z.infer<typeof reviewSchema>;

// ---------------------------------------------------------------- admin (Task 4)

/**
 * Image hosts next/image may load (must match images.remotePatterns in next.config.ts).
 * An admin entering any other host would break the product page, so it is rejected here.
 */
export const ALLOWED_IMAGE_HOSTS = ["picsum.photos", "fastly.picsum.photos"];

const remoteImageUrl = z
  .string()
  .url("Enter a full image URL.")
  .refine((u) => {
    // Zod 4 may run this even when .url() already failed, and new URL() throws on bad input.
    try {
      const url = new URL(u);
      return url.protocol === "https:" && ALLOWED_IMAGE_HOSTS.includes(url.hostname);
    } catch {
      return false;
    }
  }, `Images must be https URLs from: ${ALLOWED_IMAGE_HOSTS.join(", ")}.`);

/** An uploaded photo (/api/uploads/<uuid>.jpg) or an https URL from an allowed host. */
const imageUrl = z
  .string()
  .trim()
  .refine((u) => isUploadUrl(u) || remoteImageUrl.safeParse(u).success, {
    message: `Upload a photo, or use an https URL from: ${ALLOWED_IMAGE_HOSTS.join(", ")}.`,
  });

export const productInputSchema = z.object({
  name: z.string().trim().min(2, "Enter a name.").max(80),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "Slug: lowercase letters, numbers and dashes only.")
    .max(80),
  brand: z.string().trim().min(2, "Enter a brand.").max(60),
  description: z.string().trim().min(10, "The description needs at least 10 characters.").max(2000),
  notes: z
    .array(z.string().trim().min(1).max(40))
    .min(1, "Add at least one fragrance note.")
    .max(10),
  sizeMl: z.number().int().min(1, "Size must be at least 1 ml.").max(1000),
  // Money in integer cents (the form converts dollars to cents).
  priceCents: z.number().int().min(1, "Price must be above zero.").max(10_000_000),
  costCents: z.number().int().min(0).max(10_000_000),
  stock: z.number().int().min(0, "Stock cannot be negative.").max(100_000),
  // Slugs of rows in the admin-editable Gender list (existence is checked on save).
  gender: z.string().trim().min(1, "Pick a gender.").max(50),
  categoryId: z.string().min(1, "Pick a category.").max(50),
  images: z
    .array(z.object({ url: imageUrl, altText: z.string().trim().max(120).optional() }))
    .min(1, "Add at least one image URL.")
    .max(8),
});

export type ProductInput = z.infer<typeof productInputSchema>;

/** PATCH: any subset of the fields (e.g. only `stock` from the quick editor). */
export const productUpdateSchema = productInputSchema
  .partial()
  .refine((d) => Object.keys(d).length > 0, "Nothing to update.");

export type ProductUpdate = z.infer<typeof productUpdateSchema>;

export const orderStatusSchema = z.object({
  status: z.enum(["PENDING", "PAID", "SHIPPED", "DELIVERED", "CANCELLED"]),
});

const hex = z.string().regex(/^#[0-9a-f]{6}$/i, "Colours must look like #a1b2c3.");

export const featuredCreateSchema = z.object({
  productId: z.string().min(1, "Pick a perfume.").max(50),
  // Slug of a row in the admin-editable FeaturedTag list (existence is checked on save).
  tag: z.string().trim().min(1, "Pick a tag.").max(50),
  colorFrom: hex,
  colorTo: hex,
  glow: hex,
});

export const featuredUpdateSchema = featuredCreateSchema
  .omit({ productId: true })
  .partial()
  .refine((d) => Object.keys(d).length > 0, "Nothing to update.");

export const featuredReorderSchema = z.object({
  ids: z.array(z.string().min(1).max(50)).min(1).max(50),
});

/** Name of a new or renamed dropdown option (category, gender, featured tag). */
export const optionNameSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "The name needs at least 2 characters.")
    .max(40, "Keep the name under 40 characters.")
    .regex(/[a-z0-9]/i, "Use at least one letter or number."),
});

export const OPTION_LISTS = ["category", "gender", "tag"] as const;
export type OptionList = (typeof OPTION_LISTS)[number];
/** Facts sent with the photo to the AI description generator (only the name is required). */
export const aiDescriptionSpecsSchema = z.object({
  name: z.string().trim().max(80).default(""),
  brand: z.string().trim().max(60).default(""),
  category: z.string().trim().max(60).default(""),
  gender: z.string().trim().max(50).default(""),
  sizeMl: z.number().int().min(1).max(1000).optional(),
  notes: z.array(z.string().trim().min(1).max(40)).max(10).default([]),
});
