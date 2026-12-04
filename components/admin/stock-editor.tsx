"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { adminRequest } from "@/components/admin/admin-request";

/** Inline stock edit on the products table (PATCH with only `stock`). */
export function StockEditor({ id, name, stock }: { id: string; name: string; stock: number }) {
  const router = useRouter();
  const [value, setValue] = useState(String(stock));
  const [saving, setSaving] = useState(false);
  const changed = value !== String(stock);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const next = Number(value);
    if (!Number.isInteger(next) || next < 0) {
      toast.error("Stock must be a whole number, 0 or more.");
      return;
    }
    setSaving(true);
    const res = await adminRequest(`/api/admin/products/${id}`, "PATCH", { stock: next });
    setSaving(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success(`Stock for ${name} set to ${next}`);
    router.refresh();
  }

  return (
    <form onSubmit={save} className="flex items-center gap-1.5">
      <Input
        type="number"
        min={0}
        step={1}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        aria-label={`Stock for ${name}`}
        className="h-7 w-20"
      />
      {changed && (
        <Button type="submit" size="sm" disabled={saving}>
          Save
        </Button>
      )}
    </form>
  );
}
