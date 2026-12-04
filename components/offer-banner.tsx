import { TagIcon } from "lucide-react";

/** "Still thinking?" box on a product page for a shopper who has an active viewer offer. */
export function OfferBanner({
  name,
  percent,
  hoursLeft,
}: {
  name: string;
  percent: number;
  hoursLeft: number;
}) {
  return (
    <div
      data-testid="viewer-offer"
      className="flex items-start gap-2 rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-3 text-sm"
    >
      <TagIcon className="mt-0.5 size-4 shrink-0 text-emerald-600" aria-hidden />
      <p>
        <span className="font-medium">Still thinking about {name}?</span> You get {percent}% off
        this perfume for the next {hoursLeft} hour{hoursLeft === 1 ? "" : "s"}. The discount is
        applied automatically in your cart and at checkout.
      </p>
    </div>
  );
}
