"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { RefreshCwIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { adminRequest } from "@/components/admin/admin-request";
import { formatPrice } from "@/lib/format";

/** Set the perfume's price to the suggested one (the server checks the minimum price and logs it). */
export function ApplyPriceButton({
  productId,
  name,
  priceCents,
  reason,
}: {
  productId: string;
  name: string;
  priceCents: number;
  reason: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function apply() {
    setBusy(true);
    const res = await adminRequest("/api/admin/pricing/apply", "POST", { productId, priceCents, reason });
    setBusy(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success(`${name} is now ${formatPrice(priceCents)}`);
    router.refresh();
  }

  return (
    <Button
      type="button"
      size="sm"
      disabled={busy}
      onClick={apply}
      aria-label={`Apply suggested price ${formatPrice(priceCents)} to ${name}`}
    >
      {busy ? "Applying..." : "Apply"}
    </Button>
  );
}

/** Train a new demand model on freshly generated history and show the new error numbers. */
export function RetrainButton() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function retrain() {
    setBusy(true);
    const res = await adminRequest<{ model: { maeTest: number; baselineMae: number } }>(
      "/api/admin/pricing/retrain",
      "POST",
    );
    setBusy(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    const { maeTest, baselineMae } = res.data.model;
    toast.success(`Model retrained. Average error ${maeTest} units a day (naive guess: ${baselineMae}).`);
    router.refresh();
  }

  return (
    <Button type="button" variant="outline" disabled={busy} onClick={retrain}>
      <RefreshCwIcon className={busy ? "animate-spin" : undefined} />
      {busy ? "Retraining..." : "Retrain model"}
    </Button>
  );
}
