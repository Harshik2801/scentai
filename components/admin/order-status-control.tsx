"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { adminRequest } from "@/components/admin/admin-request";

const LABEL: Record<string, string> = {
  PAID: "Mark as paid",
  SHIPPED: "Mark as shipped",
  DELIVERED: "Mark as delivered",
  CANCELLED: "Cancel order",
};

/** Buttons for the statuses this order may move to next (rules live on the server). */
export function OrderStatusControl({ id, next }: { id: string; next: string[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  if (next.length === 0) {
    return <p className="text-sm text-muted-foreground">This order is final.</p>;
  }

  async function change(status: string) {
    if (
      status === "CANCELLED" &&
      !window.confirm("Cancel this order? The items go back into stock.")
    ) {
      return;
    }
    setBusy(true);
    const res = await adminRequest(`/api/admin/orders/${id}`, "PATCH", { status });
    setBusy(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success(status === "CANCELLED" ? "Order cancelled, stock restored" : `Order ${status}`);
    router.refresh();
  }

  return (
    <div className="flex flex-wrap gap-2">
      {next.map((status) => (
        <Button
          key={status}
          variant={status === "CANCELLED" ? "destructive" : "default"}
          disabled={busy}
          onClick={() => change(status)}
        >
          {LABEL[status] ?? status}
        </Button>
      ))}
    </div>
  );
}
