"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Trash2Icon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { adminRequest } from "@/components/admin/admin-request";

export function DeleteProductButton({
  id,
  name,
  orderCount,
}: {
  id: string;
  name: string;
  orderCount: number;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  if (orderCount > 0) {
    return (
      <p className="text-sm text-muted-foreground">
        This perfume is in {orderCount} order line(s), so it cannot be deleted. Set its stock to 0
        to stop selling it.
      </p>
    );
  }

  async function onDelete() {
    if (!window.confirm(`Delete ${name}? Its images and reviews are deleted too.`)) return;
    setBusy(true);
    const res = await adminRequest(`/api/admin/products/${id}`, "DELETE");
    setBusy(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success(`${name} deleted`);
    router.push("/admin/products");
    router.refresh();
  }

  return (
    <Button variant="destructive" onClick={onDelete} disabled={busy}>
      <Trash2Icon />
      Delete perfume
    </Button>
  );
}
