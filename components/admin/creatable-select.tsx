"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { PlusIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { adminRequest, selectClass } from "@/components/admin/admin-request";
import type { OptionList } from "@/lib/validation";

export type SelectOption = { value: string; label: string };

const NOUN: Record<OptionList, string> = { category: "category", gender: "gender", tag: "tag" };

/**
 * A dropdown whose list can grow: "Add new" opens a small field, the option is saved via
 * POST /api/admin/options/<list>, added to the list and selected. Rename and delete live on
 * the Lists page (/admin/lists).
 */
export function CreatableSelect({
  id,
  list,
  label,
  options: fromServer,
  value,
  onChange,
}: {
  id: string;
  list: OptionList;
  /** Accessible name of the select, e.g. "Category" or "Tag for Oudh Royale". */
  label: string;
  options: SelectOption[];
  value: string;
  onChange: (value: string) => void;
}) {
  const router = useRouter();
  // Options added here show at once; after router.refresh() they also arrive from the server
  // (and in every other dropdown of the same list), so merge and de-duplicate by value.
  const [added, setAdded] = useState<SelectOption[]>([]);
  const options = [...fromServer, ...added.filter((a) => !fromServer.some((o) => o.value === a.value))]
    .sort((a, b) => a.label.localeCompare(b.label));
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [saving, setSaving] = useState(false);
  const noun = NOUN[list];

  async function add() {
    setSaving(true);
    const res = await adminRequest<{ option: SelectOption }>(`/api/admin/options/${list}`, "POST", {
      name,
    });
    setSaving(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    const option = res.data.option;
    setAdded((prev) => [...prev, { value: option.value, label: option.label }]);
    onChange(option.value);
    setName("");
    setAdding(false);
    toast.success(`Added ${noun} "${option.label}"`);
    // Other dropdowns on the page (and other pages) pick it up on refresh.
    router.refresh();
  }

  return (
    <div className="space-y-1.5">
      <div className="flex gap-1.5">
        <select
          id={id}
          aria-label={label}
          className={selectClass}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        >
          {options.length === 0 && <option value="">No {noun} yet, add one</option>}
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
        {!adding && (
          <Button
            type="button"
            variant="outline"
            size="icon"
            onClick={() => setAdding(true)}
            aria-label={`Add new ${noun}`}
            title={`Add new ${noun}`}
          >
            <PlusIcon />
          </Button>
        )}
      </div>
      {adding && (
        // Not a <form>: this sits inside other forms (forms cannot be nested).
        <div className="flex gap-1.5">
          <Input
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                if (name.trim()) void add();
              }
              if (e.key === "Escape") setAdding(false);
            }}
            placeholder={`New ${noun} name`}
            aria-label={`New ${noun} name`}
            maxLength={40}
          />
          <Button type="button" size="sm" disabled={saving || !name.trim()} onClick={add}>
            Add
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={() => setAdding(false)}>
            Cancel
          </Button>
        </div>
      )}
    </div>
  );
}
