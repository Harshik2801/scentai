"use client";

import { Button } from "@/components/ui/button";
import { MAX_PER_ITEM, useCart } from "@/lib/cart-store";
import { toast } from "sonner";
import { ShoppingBagIcon } from "lucide-react";

export function AddToCartButton({
  product,
}: {
  product: {
    id: string;
    slug: string;
    name: string;
    priceCents: number;
    stock: number;
    images: { url: string }[];
  };
}) {
  const addItem = useCart((s) => s.addItem);
  const outOfStock = product.stock <= 0;

  return (
    <Button
      className="w-full"
      disabled={outOfStock}
      onClick={() => {
        const inCart =
          useCart.getState().items.find((i) => i.productId === product.id)?.quantity ?? 0;
        if (inCart >= Math.min(product.stock, MAX_PER_ITEM)) {
          toast.info(`You already have the maximum of ${product.name} in your cart`);
          return;
        }
        addItem({
          productId: product.id,
          slug: product.slug,
          name: product.name,
          priceCents: product.priceCents,
          image: product.images[0]?.url ?? "",
          maxQuantity: product.stock,
        });
        toast.success(`${product.name} added to your cart`);
      }}
    >
      <ShoppingBagIcon />
      {outOfStock ? "Sold out" : "Add to cart"}
    </Button>
  );
}
