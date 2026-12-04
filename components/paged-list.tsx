"use client";

import { Children, useEffect, useRef, useState } from "react";
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * Shows a long list a few items at a time (5 by default) with Previous / Next buttons.
 * All items are already on the page, so paging is instant and needs no server request.
 * The buttons only appear when there is more than one page.
 *
 * Usage: <PagedList label="reviews">{reviews.map((r) => <article key={r.id}>...</article>)}</PagedList>
 * Use as="ul" when the children are <li> elements.
 */
export function PagedList({
  children,
  pageSize = 5,
  label = "items",
  as: List = "div",
  className,
}: {
  children: React.ReactNode;
  pageSize?: number;
  /** Plural noun for the status text and the accessible name, e.g. "reviews". */
  label?: string;
  as?: "div" | "ul";
  className?: string;
}) {
  const items = Children.toArray(children);
  const pages = Math.max(1, Math.ceil(items.length / pageSize));
  const [requested, setPage] = useState(0);
  // The list can shrink (a review was deleted): never stay on a page that no longer exists.
  const page = Math.min(requested, pages - 1);
  const top = useRef<HTMLDivElement>(null);
  const moved = useRef(false);

  // After the user changes page, bring the top of the list back into view (not on first render).
  useEffect(() => {
    if (moved.current) top.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [page]);

  const go = (next: number) => {
    moved.current = true;
    setPage(Math.min(Math.max(next, 0), pages - 1));
  };

  const start = page * pageSize;
  const shown = items.slice(start, start + pageSize);

  return (
    <div ref={top} className="scroll-mt-4 space-y-3">
      <List className={className} data-page={page + 1}>
        {shown}
      </List>
      {pages > 1 && (
        <nav
          aria-label={`${label} pages`}
          data-testid="pager"
          className="flex flex-wrap items-center justify-between gap-2"
        >
          <p className="text-xs text-muted-foreground" aria-live="polite">
            Showing {start + 1}-{start + shown.length} of {items.length} {label}
          </p>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={page === 0}
              onClick={() => go(page - 1)}
              aria-label={`Previous ${pageSize} ${label}`}
            >
              <ChevronLeftIcon />
              Previous
            </Button>
            {pages <= 7 ? (
              <div className="flex items-center gap-1" role="group" aria-label="Pages">
                {Array.from({ length: pages }, (_, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => go(i)}
                    aria-label={`Page ${i + 1}`}
                    aria-current={i === page ? "page" : undefined}
                    className={cn(
                      "size-7 rounded-md border text-xs",
                      i === page ? "bg-foreground text-background" : "hover:bg-muted",
                    )}
                  >
                    {i + 1}
                  </button>
                ))}
              </div>
            ) : (
              <span className="min-w-16 text-center text-xs text-muted-foreground">
                Page {page + 1} of {pages}
              </span>
            )}
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={page === pages - 1}
              onClick={() => go(page + 1)}
              aria-label={`Next ${pageSize} ${label}`}
            >
              Next
              <ChevronRightIcon />
            </Button>
          </div>
        </nav>
      )}
    </div>
  );
}
