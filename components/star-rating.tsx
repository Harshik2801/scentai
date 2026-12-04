import { Star } from "lucide-react";

export function StarRating({
  rating,
  size = 14,
  showValue = false,
}: {
  rating: number;
  size?: number;
  showValue?: boolean;
}) {
  return (
    <div className="flex items-center gap-1.5">
      <div className="flex" aria-label={`Rated ${rating.toFixed(1)} out of 5`}>
        {[1, 2, 3, 4, 5].map((i) => (
          <Star
            key={i}
            width={size}
            height={size}
            className={
              i <= Math.round(rating)
                ? "fill-amber-400 text-amber-400"
                : "text-muted-foreground/30"
            }
          />
        ))}
      </div>
      {showValue && (
        <span className="text-sm text-muted-foreground">{rating.toFixed(1)}</span>
      )}
    </div>
  );
}
