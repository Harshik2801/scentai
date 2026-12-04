import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ProductCard } from "@/components/product-card";
import { products } from "@/lib/data/catalog";
import { getProductBySlug } from "@/lib/products";

describe("ProductCard", () => {
  it("renders name, brand, price, link and the family-coloured bottle (snapshot)", async () => {
    const product = await getProductBySlug("oudh-royale");
    expect(product).not.toBeNull();
    const html = renderToStaticMarkup(<ProductCard product={product!} />);

    expect(html).toContain('href="/products/oudh-royale"');
    expect(html).toContain("Oudh Royale");
    expect(html).toContain("$210.00");
    expect(html).toContain("Woody");
    expect(html).toMatchSnapshot();
  });

  it("shows a Sold out badge when stock is zero", async () => {
    const product = await getProductBySlug(products[0].slug);
    const html = renderToStaticMarkup(<ProductCard product={{ ...product!, stock: 0 }} />);
    expect(html).toContain("Sold out");
  });
});
