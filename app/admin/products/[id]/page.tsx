import Link from "next/link";
import { notFound } from "next/navigation";
import { ExternalLinkIcon } from "lucide-react";
import { listOptions } from "@/lib/admin/options";
import { getProductForAdmin } from "@/lib/admin/products";
import { ProductForm } from "@/components/admin/product-form";
import { DeleteProductButton } from "@/components/admin/delete-product-button";
import { Separator } from "@/components/ui/separator";

export const metadata = { title: "Edit perfume" };

export default async function EditProductPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [product, categories, genders] = await Promise.all([
    getProductForAdmin(id),
    listOptions("category"),
    listOptions("gender"),
  ]);
  if (!product) notFound();

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-heading text-2xl font-semibold">Edit {product.name}</h1>
        <Link
          href={`/products/${product.slug}`}
          className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
        >
          View in store
          <ExternalLinkIcon className="size-3.5" />
        </Link>
      </div>
      <ProductForm
        productId={product.id}
        categories={categories}
        genders={genders}
        initial={{
          name: product.name,
          slug: product.slug,
          brand: product.brand,
          description: product.description,
          notes: product.notes,
          sizeMl: product.sizeMl,
          priceCents: product.priceCents,
          costCents: product.costCents,
          stock: product.stock,
          gender: product.gender,
          categoryId: product.categoryId,
          images: product.images.map((i) => ({ url: i.url, altText: i.altText })),
        }}
      />
      <Separator />
      <DeleteProductButton id={product.id} name={product.name} orderCount={product._count.orderItems} />
    </div>
  );
}
