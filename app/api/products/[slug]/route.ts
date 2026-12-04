import { NextResponse } from "next/server";
import { getProductBySlug } from "@/lib/products";

/**
 * GET /api/products/[slug]
 * Returns a single product with category, images, and reviews.
 */
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ slug: string }> },
) {
  const { slug } = await params;
  const product = await getProductBySlug(slug);
  if (!product) {
    return NextResponse.json({ error: "Product not found" }, { status: 404 });
  }
  return NextResponse.json({ product });
}
