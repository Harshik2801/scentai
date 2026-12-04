"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { SparklesIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { adminRequest } from "@/components/admin/admin-request";

/** Analyse one perfume's reviews with the AI, then refresh the page. */
export function AnalyzeButton({
  productId,
  name,
  analyzed,
}: {
  productId: string;
  name: string;
  analyzed: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function run() {
    setBusy(true);
    const res = await adminRequest("/api/admin/sentiment", "POST", { productId });
    setBusy(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success(`Analysed reviews of ${name}`);
    router.refresh();
  }

  return (
    <Button
      type="button"
      size="sm"
      variant="outline"
      disabled={busy}
      onClick={run}
      aria-label={`${analyzed ? "Re-analyse" : "Analyse"} reviews of ${name}`}
    >
      {busy ? "Analysing..." : analyzed ? "Re-analyse" : "Analyse"}
    </Button>
  );
}

/** Analyse a list of perfumes one after another (one short request each), with progress. */
export function AnalyzeAllButton({ productIds }: { productIds: string[] }) {
  const router = useRouter();
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);

  async function run() {
    const total = productIds.length;
    let failed = 0;
    let lastError = "";
    for (const [i, productId] of productIds.entries()) {
      setProgress({ done: i, total });
      const res = await adminRequest("/api/admin/sentiment", "POST", { productId });
      if (!res.ok) {
        failed++;
        lastError = res.error;
        // The AI service is down or we are rate limited: the rest would fail the same way.
        if (/not available|too many/i.test(res.error)) break;
      }
    }
    setProgress(null);
    router.refresh();
    if (failed === 0) toast.success(`Analysed ${total} perfume${total === 1 ? "" : "s"}`);
    else toast.error(`${failed} failed. ${lastError}`);
  }

  const busy = progress !== null;
  return (
    <Button type="button" disabled={busy || productIds.length === 0} onClick={run}>
      <SparklesIcon />
      {busy
        ? `Analysing ${progress.done + 1} of ${progress.total}...`
        : productIds.length === 0
          ? "All analysed"
          : `Analyse ${productIds.length} pending`}
    </Button>
  );
}
