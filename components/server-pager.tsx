import Link from "next/link";
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import type { PageInfo } from "@/lib/paging";
import { cn } from "@/lib/utils";

/**
 * Previous / Next links for a list that the SERVER pages (the database returns one page at a
 * time, so the browser never receives the whole list). Each page is a real URL
 * (?page=2), so it works without JavaScript, can be bookmarked and survives a reload.
 *
 * `hrefFor(page)` builds the URL and must keep the other query parameters (like ?tab=).
 */
export function ServerPager({
  info,
  label = "items",
  hrefFor,
}: {
  info: PageInfo;
  label?: string;
  hrefFor: (page: number) => string;
}) {
  if (info.pages <= 1) return null;
  const { page, pages } = info;
  const small = "size-7 rounded-md border text-xs flex items-center justify-center";
  return (
    <nav
      aria-label={`${label} pages`}
      data-testid="pager"
      className="flex flex-wrap items-center justify-between gap-2"
    >
      <p className="text-xs text-muted-foreground" aria-live="polite">
        Showing {info.from}-{info.to} of {info.total} {label}
      </p>
      <div className="flex items-center gap-2">
        {page > 1 ? (
          <Link
            href={hrefFor(page - 1)}
            rel="prev"
            aria-label={`Previous ${info.pageSize} ${label}`}
            className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
          >
            <ChevronLeftIcon />
            Previous
          </Link>
        ) : (
          <span
            aria-disabled="true"
            className={cn(buttonVariants({ variant: "outline", size: "sm" }), "pointer-events-none opacity-50")}
          >
            <ChevronLeftIcon />
            Previous
          </span>
        )}
        {pages <= 7 ? (
          <div className="flex items-center gap-1" role="group" aria-label="Pages">
            {Array.from({ length: pages }, (_, i) => i + 1).map((n) =>
              n === page ? (
                <span key={n} aria-current="page" aria-label={`Page ${n}`} className={cn(small, "bg-foreground text-background")}>
                  {n}
                </span>
              ) : (
                <Link key={n} href={hrefFor(n)} aria-label={`Page ${n}`} className={cn(small, "hover:bg-muted")}>
                  {n}
                </Link>
              ),
            )}
          </div>
        ) : (
          <span className="min-w-16 text-center text-xs text-muted-foreground">
            Page {page} of {pages}
          </span>
        )}
        {page < pages ? (
          <Link
            href={hrefFor(page + 1)}
            rel="next"
            aria-label={`Next ${info.pageSize} ${label}`}
            className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
          >
            Next
            <ChevronRightIcon />
          </Link>
        ) : (
          <span
            aria-disabled="true"
            className={cn(buttonVariants({ variant: "outline", size: "sm" }), "pointer-events-none opacity-50")}
          >
            Next
            <ChevronRightIcon />
          </span>
        )}
      </div>
    </nav>
  );
}
