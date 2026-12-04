import { listOptions } from "@/lib/admin/options";
import { ProductForm } from "@/components/admin/product-form";

export const metadata = { title: "New perfume" };

export default async function NewProductPage() {
  const [categories, genders] = await Promise.all([listOptions("category"), listOptions("gender")]);
  return (
    <div className="space-y-4">
      <h1 className="font-heading text-2xl font-semibold">New perfume</h1>
      <ProductForm categories={categories} genders={genders} />
    </div>
  );
}
