import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeftIcon } from "lucide-react";
import { auth } from "@/auth";
import { getProductBySlug, getProducts } from "@/lib/products";
import { getReviewEligibility, type ReviewEligibility } from "@/lib/reviews";
import { ProductGallery } from "@/components/product-gallery";
import { AddToCartButton } from "@/components/add-to-cart-button";
import { ReviewsSection } from "@/components/reviews-section";
import { SentimentSummary } from "@/components/sentiment-summary";
import { OfferBanner } from "@/components/offer-banner";
import { ProductViewTracker } from "@/components/product-view-tracker";
import { discountedCents, getOffers, hoursLeft } from "@/lib/offers";
import { getProductSentiment } from "@/lib/sentiment";
import { ProductCard } from "@/components/product-card";
import { StarRating } from "@/components/star-rating";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { formatPrice } from "@/lib/format";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const p = await getProductBySlug(slug);
  if (!p) return { title: "Not found" };
  return { title: p.name, description: p.description };
}

export default async function ProductPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const product = await getProductBySlug(slug);
  if (!product) notFound();

  const related = (
    await getProducts({ category: product.category.slug, sort: "rating" })
  )
    .filter((p) => p.id !== product.id)
    .slice(0, 4);

  const sentiment = await getProductSentiment(product.id);
  const session = await auth();
  // A signed-in shopper who keeps coming back to this perfume may have a viewer offer (a discount).
  let offer: { percent: number; expiresAt: Date } | undefined;
  if (session?.user?.id) {
    try {
      offer = (await getOffers(session.user.id, [product.id])).get(product.id);
    } catch {
      // Database unavailable (sample-data mode): show the normal price.
    }
  }
  let eligibility: ReviewEligibility = { status: "signed-out" };
  try {
    eligibility = await getReviewEligibility(session?.user?.id, product.id);
  } catch {
    // Database unavailable (sample-data mode): show the page without the review form.
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      <ProductViewTracker slug={product.slug} />
      {/* keep the family's colour theme on the product page */}
      <div data-theme={product.category.slug} hidden />
      <Link
        href={`/category/${product.category.slug}`}
        className="mb-5 inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
      >
        <ArrowLeftIcon className="size-4" />
        {product.category.name} perfumes
      </Link>
      <div className="grid gap-8 lg:grid-cols-2">
        <ProductGallery images={product.images} alt={product.name} />

        <div className="space-y-5">
          <div>
            <p className="text-sm text-muted-foreground">{product.brand}</p>
            <h1 className="mt-1 font-heading text-3xl font-semibold">
              {product.name}
            </h1>
            <div className="mt-2 flex items-center gap-2">
              <StarRating rating={product.rating} showValue />
              <span className="text-sm text-muted-foreground">
                · {product.reviewCount} reviews
              </span>
            </div>
          </div>

          <div className="flex items-baseline gap-3">
            <p className="font-heading text-2xl font-semibold" data-testid="product-price">
              {formatPrice(offer ? discountedCents(product.priceCents, offer.percent) : product.priceCents)}
            </p>
            {offer && (
              <p className="text-base text-muted-foreground line-through" data-testid="product-list-price">
                {formatPrice(product.priceCents)}
              </p>
            )}
          </div>
          {offer && (
            <OfferBanner
              name={product.name}
              percent={offer.percent}
              hoursLeft={hoursLeft(offer.expiresAt)}
            />
          )}

          <div className="flex flex-wrap gap-1.5">
            <Badge variant="secondary">{product.category.name}</Badge>
            <Badge variant="outline" className="capitalize">
              {product.genderName}
            </Badge>
            <Badge variant="outline">{product.sizeMl} ml</Badge>
            {product.stock > 0 ? (
              <Badge variant="outline">In stock</Badge>
            ) : (
              <Badge variant="destructive">Sold out</Badge>
            )}
          </div>

          <p className="text-muted-foreground">{product.description}</p>

          <div>
            <p className="text-sm font-medium">Fragrance notes</p>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {product.notes.map((n) => (
                <Badge key={n} variant="secondary">
                  {n}
                </Badge>
              ))}
            </div>
          </div>

          <AddToCartButton product={product} />
        </div>
      </div>

      <Separator className="my-10" />
      <SentimentSummary sentiment={sentiment} />
      <ReviewsSection product={product} eligibility={eligibility} />

      {related.length > 0 && (
        <section className="mt-12">
          <h2 className="mb-4 font-heading text-xl font-semibold">
            You may also like
          </h2>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
            {related.map((p) => (
              <ProductCard key={p.id} product={p} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
