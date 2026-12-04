"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowDownIcon, ArrowUpIcon, Trash2Icon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { adminRequest, selectClass } from "@/components/admin/admin-request";
import { CreatableSelect, type SelectOption } from "@/components/admin/creatable-select";

export type FeaturedRow = {
  id: string;
  tag: string;
  colorFrom: string;
  colorTo: string;
  glow: string;
  product: { name: string; slug: string; stock: number };
};

const COLOR_FIELDS = [
  { key: "colorFrom", label: "Liquid top" },
  { key: "colorTo", label: "Liquid bottom" },
  { key: "glow", label: "Glow" },
] as const;

function Row({
  row,
  index,
  count,
  busy,
  tags,
  onMove,
  onSaved,
}: {
  row: FeaturedRow;
  tags: SelectOption[];
  index: number;
  count: number;
  busy: boolean;
  onMove: (index: number, delta: -1 | 1) => void;
  onSaved: () => void;
}) {
  const [draft, setDraft] = useState({
    tag: row.tag,
    colorFrom: row.colorFrom,
    colorTo: row.colorTo,
    glow: row.glow,
  });
  const [saving, setSaving] = useState(false);
  const dirty =
    draft.tag !== row.tag ||
    draft.colorFrom !== row.colorFrom ||
    draft.colorTo !== row.colorTo ||
    draft.glow !== row.glow;
  const name = row.product.name;

  async function save() {
    setSaving(true);
    const res = await adminRequest(`/api/admin/featured/${row.id}`, "PATCH", draft);
    setSaving(false);
    if (!res.ok) return toast.error(res.error);
    toast.success(`${name} updated`);
    onSaved();
  }

  async function remove() {
    if (!window.confirm(`Remove ${name} from the home page carousel?`)) return;
    setSaving(true);
    const res = await adminRequest(`/api/admin/featured/${row.id}`, "DELETE");
    setSaving(false);
    if (!res.ok) return toast.error(res.error);
    toast.success(`${name} removed from the carousel`);
    onSaved();
  }

  return (
    <li className="flex flex-wrap items-end gap-4 rounded-xl border p-4" data-testid="featured-row">
      <div className="flex items-center gap-3">
        <span
          aria-hidden
          className="size-10 rounded-full"
          style={{ background: `linear-gradient(${draft.colorFrom}, ${draft.colorTo})`, boxShadow: `0 0 16px ${draft.glow}` }}
        />
        <div>
          <p className="font-medium">
            {index + 1}. {name}
          </p>
          <p className="text-xs text-muted-foreground">
            {row.product.stock > 0 ? `${row.product.stock} in stock` : "Sold out"}
          </p>
        </div>
      </div>

      <div className="space-y-1">
        <Label htmlFor={`tag-${row.id}`}>Tag</Label>
        <CreatableSelect
          id={`tag-${row.id}`}
          list="tag"
          label={`Tag for ${name}`}
          options={tags}
          value={draft.tag}
          onChange={(tag) => setDraft((d) => ({ ...d, tag }))}
        />
      </div>

      {COLOR_FIELDS.map((c) => (
        <div key={c.key} className="space-y-1">
          <Label htmlFor={`${c.key}-${row.id}`}>{c.label}</Label>
          <input
            id={`${c.key}-${row.id}`}
            type="color"
            aria-label={`${c.label} colour for ${name}`}
            className="block h-8 w-12 cursor-pointer rounded border"
            value={draft[c.key]}
            onChange={(e) => setDraft((d) => ({ ...d, [c.key]: e.target.value }))}
          />
        </div>
      ))}

      <div className="ml-auto flex gap-1.5">
        <Button
          size="icon-sm"
          variant="outline"
          aria-label={`Move ${name} up`}
          disabled={busy || index === 0}
          onClick={() => onMove(index, -1)}
        >
          <ArrowUpIcon />
        </Button>
        <Button
          size="icon-sm"
          variant="outline"
          aria-label={`Move ${name} down`}
          disabled={busy || index === count - 1}
          onClick={() => onMove(index, 1)}
        >
          <ArrowDownIcon />
        </Button>
        <Button size="sm" disabled={!dirty || saving} onClick={save} aria-label={`Save ${name}`}>
          Save
        </Button>
        <Button
          size="sm"
          variant="destructive"
          disabled={saving}
          onClick={remove}
          aria-label={`Remove ${name}`}
        >
          <Trash2Icon />
        </Button>
      </div>
    </li>
  );
}

export function FeaturedManager({
  rows,
  candidates,
  tags,
}: {
  rows: FeaturedRow[];
  candidates: { id: string; name: string }[];
  tags: SelectOption[];
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [add, setAdd] = useState({
    productId: candidates[0]?.id ?? "",
    tag: tags[0]?.value ?? "",
    colorFrom: "#fde68a",
    colorTo: "#9d174d",
    glow: "#f0abfc",
  });

  async function move(index: number, delta: -1 | 1) {
    const ids = rows.map((r) => r.id);
    [ids[index], ids[index + delta]] = [ids[index + delta], ids[index]];
    setBusy(true);
    const res = await adminRequest("/api/admin/featured", "PUT", { ids });
    setBusy(false);
    if (!res.ok) return toast.error(res.error);
    router.refresh();
  }

  async function onAdd(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const res = await adminRequest("/api/admin/featured", "POST", add);
    setBusy(false);
    if (!res.ok) return toast.error(res.error);
    toast.success("Added to the carousel");
    router.refresh();
  }

  return (
    <div className="space-y-6">
      {rows.length === 0 ? (
        <p className="rounded-xl border p-6 text-sm text-muted-foreground">
          Nothing is featured, so the home page hides the carousel.
        </p>
      ) : (
        <ol className="space-y-3">
          {rows.map((row, i) => (
            // key includes the values so a refresh after saving resets the row's draft
            <Row
              key={`${row.id}-${row.tag}-${row.colorFrom}-${row.colorTo}-${row.glow}`}
              row={row}
              index={i}
              count={rows.length}
              busy={busy}
              tags={tags}
              onMove={move}
              onSaved={() => router.refresh()}
            />
          ))}
        </ol>
      )}

      <form onSubmit={onAdd} className="space-y-3 rounded-xl border p-4">
        <h2 className="font-medium">Add a perfume to the carousel</h2>
        {candidates.length === 0 ? (
          <p className="text-sm text-muted-foreground">Every perfume is already featured.</p>
        ) : (
          <div className="flex flex-wrap items-end gap-4">
            <div className="min-w-56 space-y-1">
              <Label htmlFor="add-product">Perfume</Label>
              <select
                id="add-product"
                className={selectClass}
                value={add.productId}
                onChange={(e) => setAdd((a) => ({ ...a, productId: e.target.value }))}
              >
                {candidates.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="add-tag">Tag</Label>
              <CreatableSelect
                id="add-tag"
                list="tag"
                label="Tag"
                options={tags}
                value={add.tag}
                onChange={(tag) => setAdd((a) => ({ ...a, tag }))}
              />
            </div>
            {COLOR_FIELDS.map((c) => (
              <div key={c.key} className="space-y-1">
                <Label htmlFor={`add-${c.key}`}>{c.label}</Label>
                <input
                  id={`add-${c.key}`}
                  type="color"
                  className="block h-8 w-12 cursor-pointer rounded border"
                  value={add[c.key]}
                  onChange={(e) => setAdd((a) => ({ ...a, [c.key]: e.target.value }))}
                />
              </div>
            ))}
            <Button type="submit" disabled={busy}>
              Add to carousel
            </Button>
          </div>
        )}
      </form>
    </div>
  );
}
