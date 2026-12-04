import { NextResponse } from "next/server";
import { getProducts } from "@/lib/products";
import { parseProductQuery } from "@/lib/validation";

/**
 * GET /api/products?q=&category=&sort=&min=&max=
 * Returns { count, products }. Invalid query parameters get a 400 with details
 * instead of silently returning unfiltered data.
 */
export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const parsed = parseProductQuery(Object.fromEntries(searchParams));
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid query parameters", details: parsed.error.flatten().fieldErrors },
      { status: 400 },
    );
  }
  const products = await getProducts(parsed.data);
  return NextResponse.json({ count: products.length, products });
}
