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
  const [aiFile, setAiFile] = useState<File | null>(null); // latest photo picked this session
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState("");
  const [aiBusy, setAiBusy] = useState(false);
  const [aiError, setAiError] = useState("");
  const [aiResult, setAiResult] = useState<{ title: string; tags: string[] } | null>(null);

  const set = (key: keyof typeof v) => (e: { target: { value: string } }) => {
    const value = e.target.value;
    setV((prev) => ({
      ...prev,
      [key]: value,
      // Suggest a slug from the name until the admin edits the slug themselves.
      ...(key === "name" && !slugTouched ? { slug: slugify(value) } : {}),
    }));
  };

  /** Upload each chosen photo, add its URL to the images list, remember the last one for the AI. */
  async function uploadPhotos(files: FileList | null) {
    if (!files?.length) return;
    setUploadError("");
    setUploading(true);
    const urls: string[] = [];
    for (const file of Array.from(files)) {
      const form = new FormData();
      form.append("image", file);
      try {
        const res = await fetch("/api/admin/uploads", { method: "POST", body: form });
        const data = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
        if (!res.ok || !data.url) {
          setUploadError(data.error ?? `Upload failed (${res.status}).`);
          continue;
        }
        urls.push(data.url);
        setAiFile(file);
      } catch {
        setUploadError("Network error. Please try again.");
      }
    }
    if (urls.length) {
      setV((prev) => ({ ...prev, images: [prev.images.trim(), ...urls].filter(Boolean).join("\n") }));
    }
    setUploading(false);
  }

  /** Send the photo + typed specs to the AI route and fill the description with the result. */
  async function generateWithAi() {
    setAiError("");
    if (!aiFile) {
      setAiError("Upload a product photo first.");
      return;
    }
    const form = new FormData();
    form.append("image", aiFile);
    form.append(
      "specs",
      JSON.stringify({
        name: v.name,
        brand: v.brand,
        category: categories.find((c) => c.value === v.categoryId)?.label ?? "",
        gender: genders.find((g) => g.value === v.gender)?.label ?? "",
        sizeMl: Number(v.sizeMl) || undefined,
        notes: v.notes.split(",").map((n) => n.trim()).filter(Boolean),
      }),
    );
    setAiBusy(true);
    try {
      const res = await fetch("/api/admin/ai/description", { method: "POST", body: form });
      const data = (await res.json().catch(() => ({}))) as {
        title?: string;
        description?: string;
        tags?: string[];
        name?: string;
        brand?: string;
        notes?: string[];
        error?: string;
      };
      if (!res.ok || !data.description) {
        setAiError(data.error ?? `Request failed (${res.status}).`);
        return;
      }
      // The description is replaced; name, brand and notes only fill fields the admin left empty.
      setV((prev) => ({
        ...prev,
        description: data.description ?? prev.description,
        name: prev.name.trim() ? prev.name : (data.name ?? ""),
        brand: prev.brand.trim() ? prev.brand : (data.brand ?? ""),
        notes: prev.notes.trim() ? prev.notes : (data.notes ?? []).join(", "),
        ...(!prev.name.trim() && !slugTouched && data.name ? { slug: slugify(data.name) } : {}),
      }));
      setAiResult({ title: data.title ?? "", tags: data.tags ?? [] });
      toast.success("Generated. Check the name, brand, notes and description before saving.");
    } catch {
      setAiError("Network error. Please try again.");
    } finally {
      setAiBusy(false);
    }
  }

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
      <div className="space-y-2">
        <Label htmlFor="p-photos">Product photos</Label>
        <Input
          id="p-photos"
          type="file"
          multiple
          accept="image/jpeg,image/png,image/webp"
          disabled={uploading}
          onChange={(e) => {
            void uploadPhotos(e.target.files);
            e.target.value = "";
          }}
        />
        <p className="text-xs text-muted-foreground">
          {uploading ? "Uploading..." : "JPEG, PNG or WebP, up to 5 MB each. The first photo is the main one."}
        </p>
        {uploadError && (
          <p role="alert" className="text-sm text-destructive">
            {uploadError}
          </p>
        )}
        <Label htmlFor="p-images" className="pt-2">
          Image list (one per line: uploaded photos, or https://picsum.photos/... URLs)
        </Label>
        <textarea
          id="p-images"
          required
          rows={3}
          className={textareaClass}
          value={v.images}
          onChange={set("images")}
          placeholder="Upload a photo above, or paste a URL"
        />
      </div>
      <div className="space-y-3 rounded-lg border border-dashed border-input p-4">
        <p className="text-sm font-medium">AI description</p>
        <p className="text-xs text-muted-foreground">
          Upload a photo of the bottle above, then click the button. The AI reads the brand and name
          from the bottle and writes the description. It fills empty name, brand and notes fields only,
          so anything you typed is kept. Its notes are a best guess: check them before saving.
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <Button
            type="button"
            variant="outline"
            disabled={aiBusy || uploading}
            onClick={generateWithAi}
          >
            {aiBusy ? "Generating..." : "Generate Description with AI"}
          </Button>
        </div>
        {aiError && (
          <p role="alert" className="text-sm text-destructive">
            {aiError}
          </p>
        )}
        {aiResult && (
          <div className="space-y-2 text-sm">
            <p>
              <span className="font-medium">Suggested SEO title:</span> {aiResult.title}{" "}
              <button
                type="button"
                className="text-xs underline"
                onClick={() => set("name")({ target: { value: aiResult.title } })}
              >
                Use as name
              </button>
            </p>
            <p>
              <span className="font-medium">Suggested tags:</span> {aiResult.tags.join(", ")}
            </p>
          </div>
        )}
      </div>
      <Button type="submit" disabled={saving}>
        {saving ? "Saving..." : editing ? "Save changes" : "Create perfume"}
      </Button>
    </form>
  );
}
