"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { adminRequest } from "@/components/admin/admin-request";
import { CreatableSelect, type SelectOption } from "@/components/admin/creatable-select";

export type ProductFormValues = {
  name: string;
  slug: string;
  brand: string;
  description: string;
  notes: string[];
  sizeMl: number;
  priceCents: number;
  costCents: number;
  stock: number;
  gender: string;
  categoryId: string;
  images: { url: string; altText: string | null }[];
};

const textareaClass =
  "w-full rounded-lg border border-input bg-transparent px-2.5 py-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30";

/** "My Perfume No. 5" -> "my-perfume-no-5" */
const slugify = (s: string) =>
  s
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

const centsToDollars = (c: number) => (c / 100).toFixed(2);

/** "12.5" -> 1250; returns NaN for anything that is not a plain amount. */
function dollarsToCents(value: string) {
  if (!/^\d+(\.\d{1,2})?$/.test(value.trim())) return NaN;
  return Math.round(Number(value) * 100);
}

/** Create (no `productId`) or edit a perfume. Prices are typed in dollars, sent as cents. */
export function ProductForm({
  productId,
  initial,
  categories,
  genders,
}: {
  productId?: string;
  initial?: ProductFormValues;
  categories: SelectOption[];
  genders: SelectOption[];
}) {
  const router = useRouter();
  const editing = Boolean(productId);
  const [v, setV] = useState({
    name: initial?.name ?? "",
    slug: initial?.slug ?? "",
    brand: initial?.brand ?? "",
    description: initial?.description ?? "",
    notes: initial?.notes.join(", ") ?? "",
    sizeMl: String(initial?.sizeMl ?? 50),
    price: initial ? centsToDollars(initial.priceCents) : "",
    cost: initial ? centsToDollars(initial.costCents) : "",
    stock: String(initial?.stock ?? 0),
    gender: initial?.gender ?? (genders.some((g) => g.value === "unisex") ? "unisex" : genders[0]?.value ?? ""),
    categoryId: initial?.categoryId ?? categories[0]?.value ?? "",
    images: initial?.images.map((i) => i.url).join("\n") ?? "",
  });
  const [slugTouched, setSlugTouched] = useState(editing);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const set = (key: keyof typeof v) => (e: { target: { value: string } }) => {
    const value = e.target.value;
    setV((prev) => ({
      ...prev,
      [key]: value,
      // Suggest a slug from the name until the admin edits the slug themselves.
      ...(key === "name" && !slugTouched ? { slug: slugify(value) } : {}),
    }));
  };

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    const priceCents = dollarsToCents(v.price);
    const costCents = dollarsToCents(v.cost || "0");
    if (Number.isNaN(priceCents) || Number.isNaN(costCents)) {
      setError("Enter prices like 89 or 89.50.");
      return;
    }
    const body = {
      name: v.name,
      slug: v.slug,
      brand: v.brand,
      description: v.description,
      notes: v.notes.split(",").map((n) => n.trim()).filter(Boolean),
      sizeMl: Number(v.sizeMl),
      priceCents,
      costCents,
      stock: Number(v.stock),
      gender: v.gender,
      categoryId: v.categoryId,
      images: v.images
        .split("\n")
        .map((u) => u.trim())
        .filter(Boolean)
        .map((url) => ({ url, altText: v.name })),
    };

    setSaving(true);
    const res = editing
      ? await adminRequest(`/api/admin/products/${productId}`, "PATCH", body)
      : await adminRequest<{ product: { id: string } }>("/api/admin/products", "POST", body);
    setSaving(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    toast.success(editing ? "Perfume saved" : "Perfume created");
    router.push("/admin/products");
    router.refresh();
  }

  return (
    <form onSubmit={onSubmit} className="max-w-2xl space-y-4">
      {error && (
        <p
          role="alert"
          className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
        >
          {error}
        </p>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="p-name">Name</Label>
          <Input id="p-name" required value={v.name} onChange={set("name")} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="p-slug">Slug (URL)</Label>
          <Input
            id="p-slug"
            required
            value={v.slug}
            onChange={(e) => {
              setSlugTouched(true);
              set("slug")(e);
            }}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="p-brand">Brand</Label>
          <Input id="p-brand" required value={v.brand} onChange={set("brand")} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="p-category">Category</Label>
          <CreatableSelect
            id="p-category"
            list="category"
            label="Category"
            options={categories}
            value={v.categoryId}
            onChange={(value) => set("categoryId")({ target: { value } })}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="p-gender">Gender</Label>
          <CreatableSelect
            id="p-gender"
            list="gender"
            label="Gender"
            options={genders}
            value={v.gender}
            onChange={(value) => set("gender")({ target: { value } })}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="p-size">Size (ml)</Label>
          <Input id="p-size" type="number" min={1} required value={v.sizeMl} onChange={set("sizeMl")} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="p-price">Price ($)</Label>
          <Input id="p-price" inputMode="decimal" required value={v.price} onChange={set("price")} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="p-cost">Cost ($)</Label>
          <Input id="p-cost" inputMode="decimal" value={v.cost} onChange={set("cost")} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="p-stock">Stock</Label>
          <Input id="p-stock" type="number" min={0} required value={v.stock} onChange={set("stock")} />
        </div>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="p-notes">Fragrance notes (comma separated)</Label>
        <Input id="p-notes" required value={v.notes} onChange={set("notes")} placeholder="Rose, Oud, Amber" />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="p-description">Description</Label>
        <textarea
          id="p-description"
          required
          rows={4}
          className={textareaClass}
          value={v.description}
          onChange={set("description")}
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="p-images">Image URLs (one per line, https://picsum.photos/...)</Label>
        <textarea
          id="p-images"
          required
          rows={3}
          className={textareaClass}
          value={v.images}
          onChange={set("images")}
          placeholder="https://picsum.photos/seed/my-perfume/800/1000"
        />
      </div>

      <Button type="submit" disabled={saving}>
        {saving ? "Saving..." : editing ? "Save changes" : "Create perfume"}
      </Button>
    </form>
  );
}
