"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Trash2Icon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { adminRequest } from "@/components/admin/admin-request";

/** Delete one perfume review or store review after a confirmation. */
export function DeleteReviewButton({
  kind,
  id,
  title,
}: {
  kind: "product" | "store";
  id: string;
  title: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function onDelete() {
    if (!window.confirm(`Delete the review "${title}"? This cannot be undone.`)) return;
    setBusy(true);
    const url = kind === "product" ? `/api/admin/reviews/${id}` : `/api/admin/store-reviews/${id}`;
    const res = await adminRequest(url, "DELETE");
    setBusy(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success("Review deleted");
    router.refresh();
  }

  return (
    <Button
      size="sm"
      variant="destructive"
      onClick={onDelete}
      disabled={busy}
      aria-label={`Delete review ${title}`}
    >
      <Trash2Icon />
      Delete
    </Button>
  );
}
