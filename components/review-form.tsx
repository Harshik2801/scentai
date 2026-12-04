"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Star } from "lucide-react";
import { toast } from "sonner";
import type { ReviewEligibility } from "@/lib/reviews";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

/** Texts per review kind: a perfume (product page) or the store itself (/reviews). */
const COPY = {
  product: {
    signedOut: "to review this perfume. Reviews are open to customers who bought it.",
    notPurchased: "Only customers who bought this perfume can review it.",
    alreadyReviewed: "Thanks, you have already reviewed this perfume.",
    heading: "Write a review",
  },
  store: {
    signedOut: "to review our service. Reviews are open to customers who have ordered.",
    notPurchased: "You can review our service after your first order.",
    alreadyReviewed: "Thanks, you have already reviewed our store.",
    heading: "Rate our service",
  },
} as const;

type ReviewTarget = { kind: "product"; slug: string } | { kind: "store" };

export function ReviewForm({
  target,
  eligibility,
}: {
  target: ReviewTarget;
  eligibility: ReviewEligibility;
}) {
  const copy = COPY[target.kind];
  const endpoint =
    target.kind === "product"
      ? `/api/products/${encodeURIComponent(target.slug)}/reviews`
      : "/api/store-reviews";
  const returnTo = target.kind === "product" ? `/products/${target.slug}` : "/reviews";
  const router = useRouter();
  const [rating, setRating] = useState(0);
  const [hover, setHover] = useState(0);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  if (eligibility.status === "signed-out") {
    return (
      <p className="rounded-lg border p-4 text-sm text-muted-foreground">
        <Link
          href={`/login?callbackUrl=${returnTo}`}
          className="font-medium text-foreground hover:underline"
        >
          Sign in
        </Link>{" "}
        {copy.signedOut}
      </p>
    );
  }
  if (eligibility.status === "not-purchased") {
    return (
      <p className="rounded-lg border p-4 text-sm text-muted-foreground">
        {copy.notPurchased}
      </p>
    );
  }
  if (eligibility.status === "already-reviewed") {
    return (
      <p className="rounded-lg border p-4 text-sm text-muted-foreground">
        {copy.alreadyReviewed}
      </p>
    );
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (rating === 0) {
      setError("Pick a rating.");
      return;
    }
    setLoading(true);
    setError("");
    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rating, title, body }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setError(data.error ?? "Could not save the review.");
        setLoading(false);
        return;
      }
      toast.success("Thanks for your review!");
      // Re-render the server component so the new review and rating show up.
      router.refresh();
    } catch {
      setError("Something went wrong. Please try again.");
      setLoading(false);
    }
  }

  const shown = hover || rating;

  return (
    <form onSubmit={onSubmit} className="space-y-4 rounded-lg border p-4">
      <h3 className="font-medium">{copy.heading}</h3>
      {error && (
        <p
          role="alert"
          className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
        >
          {error}
        </p>
      )}
      <div
        role="radiogroup"
        aria-label="Rating"
        className="flex gap-1"
        onMouseLeave={() => setHover(0)}
      >
        {[1, 2, 3, 4, 5].map((i) => (
          <button
            key={i}
            type="button"
            role="radio"
            aria-checked={rating === i}
            aria-label={`${i} star${i > 1 ? "s" : ""}`}
            onClick={() => setRating(i)}
            onMouseEnter={() => setHover(i)}
            className="rounded p-0.5 outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Star
              className={
                i <= shown ? "size-6 fill-amber-400 text-amber-400" : "size-6 text-muted-foreground/40"
              }
            />
          </button>
        ))}
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="review-title">Title</Label>
        <Input
          id="review-title"
          required
          minLength={3}
          maxLength={80}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="review-body">Your review</Label>
        <textarea
          id="review-body"
          required
          minLength={10}
          maxLength={2000}
          rows={4}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          className="w-full rounded-lg border border-input bg-transparent px-2.5 py-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30"
        />
      </div>
      <Button type="submit" disabled={loading}>
        {loading ? "Submitting..." : "Submit review"}
      </Button>
    </form>
  );
}
