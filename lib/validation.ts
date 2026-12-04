import { z } from "zod";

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
