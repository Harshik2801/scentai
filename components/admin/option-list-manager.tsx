"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Trash2Icon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { adminRequest } from "@/components/admin/admin-request";
import type { OptionList } from "@/lib/validation";

type Option = { value: string; label: string; usage: number };

function OptionRow({
  list,
  option,
  usedBy,
}: {
  list: OptionList;
  option: Option;
  usedBy: string;
}) {
  const router = useRouter();
  const [name, setName] = useState(option.label);
  const [busy, setBusy] = useState(false);
  const url = `/api/admin/options/${list}/${encodeURIComponent(option.value)}`;

  async function rename(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const res = await adminRequest(url, "PATCH", { name });
    setBusy(false);
    if (!res.ok) return toast.error(res.error);
    toast.success(`Renamed to "${name.trim()}"`);
    router.refresh();
  }

  async function remove() {
    if (!window.confirm(`Delete "${option.label}"?`)) return;
    setBusy(true);
    const res = await adminRequest(url, "DELETE");
    setBusy(false);
    if (!res.ok) return toast.error(res.error);
    toast.success(`Deleted "${option.label}"`);
    router.refresh();
  }

  return (
    <li className="flex flex-wrap items-center gap-2 py-2" data-testid={`option-${list}`}>
      <form onSubmit={rename} className="flex flex-1 items-center gap-2">
        <Input
          value={name}
          onChange={(e) => setName(e.target.value)}
          aria-label={`Name of ${option.label}`}
          maxLength={40}
          className="max-w-56"
        />
        {name.trim() !== option.label && (
          <Button type="submit" size="sm" disabled={busy || name.trim().length < 2}>
            Save
          </Button>
        )}
        <span className="text-xs text-muted-foreground">
          used by {option.usage} {usedBy}
        </span>
      </form>
      <Button
        size="sm"
        variant="destructive"
        disabled={busy || option.usage > 0}
        onClick={remove}
        aria-label={`Delete ${option.label}`}
        title={option.usage > 0 ? "In use: change those items first" : undefined}
      >
        <Trash2Icon />
      </Button>
    </li>
  );
}

/** One editable list: rename inline, delete unused options, add new ones. */
export function OptionListManager({
  list,
  title,
  description,
  usedBy,
  options,
}: {
  list: OptionList;
  title: string;
  description: string;
  usedBy: string;
  options: Option[];
}) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const res = await adminRequest(`/api/admin/options/${list}`, "POST", { name });
    setBusy(false);
    if (!res.ok) return toast.error(res.error);
    toast.success(`Added "${name.trim()}"`);
    setName("");
    router.refresh();
  }

  return (
    <section className="rounded-xl border p-4" aria-labelledby={`list-${list}`}>
      <h2 id={`list-${list}`} className="font-medium">
        {title}
      </h2>
      <p className="text-sm text-muted-foreground">{description}</p>
      <ul className="mt-2 divide-y">
        {options.map((o) => (
          // key includes the label so a rename resets the field
          <OptionRow key={`${o.value}-${o.label}`} list={list} option={o} usedBy={usedBy} />
        ))}
      </ul>
      <form onSubmit={add} className="mt-3 flex gap-2">
        <Input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="New name"
          aria-label={`New ${title.toLowerCase()} name`}
          maxLength={40}
          className="max-w-56"
        />
        <Button type="submit" size="sm" disabled={busy || name.trim().length < 2}>
          Add
        </Button>
      </form>
    </section>
  );
}
