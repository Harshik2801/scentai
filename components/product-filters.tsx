"use client";

import { useCallback, useEffect, useRef } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { SearchIcon } from "lucide-react";
import { Input } from "@/components/ui/input";
import type { CategoryView } from "@/lib/products";

const selectClass =
  "h-8 rounded-lg border border-input bg-transparent px-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30";

export function ProductFilters({
  categories,
  hideCategory = false,
}: {
  categories: CategoryView[];
  /** Hide the category dropdown on pages that are already scoped to one family. */
  hideCategory?: boolean;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();

  const set = useCallback(
    (key: string, value: string) => {
      const params = new URLSearchParams(searchParams.toString());
      if (value) params.set(key, value);
      else params.delete(key);
      // replace (not push) so typing and tweaking filters does not fill the Back button
      router.replace(`?${params.toString()}`, { scroll: false });
    },
    [router, searchParams],
  );

  // Debounce the search box: wait for a pause in typing before updating the URL.
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (searchTimer.current) clearTimeout(searchTimer.current);
  }, []);
  function onSearchChange(value: string) {
    if (searchTimer.current) clearTimeout(searchTimer.current);
    searchTimer.current = setTimeout(() => set("q", value), 350);
  }

  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
      <div className="relative flex-1">
        <SearchIcon className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          defaultValue={searchParams.get("q") ?? ""}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder="Search fragrances, brands, notes…"
          className="pl-8"
          aria-label="Search"
        />
      </div>

      {!hideCategory && (
        <select
          value={searchParams.get("category") ?? ""}
          onChange={(e) => set("category", e.target.value)}
          className={selectClass}
          aria-label="Category"
        >
          <option value="">All categories</option>
          {categories.map((c) => (
            <option key={c.slug} value={c.slug}>
              {c.name}
            </option>
          ))}
        </select>
      )}

      <select
        value={searchParams.get("sort") ?? "newest"}
        onChange={(e) => set("sort", e.target.value)}
        className={selectClass}
        aria-label="Sort by"
      >
        <option value="newest">Newest</option>
        <option value="price-asc">Price: Low to High</option>
        <option value="price-desc">Price: High to Low</option>
        <option value="rating">Top rated</option>
      </select>

      <div className="flex items-center gap-1.5">
        <Input
          type="number"
          min={0}
          defaultValue={searchParams.get("min") ?? ""}
          onBlur={(e) => set("min", e.target.value)}
          placeholder="Min $"
          className="w-20"
          aria-label="Minimum price"
        />
        <span className="text-muted-foreground">–</span>
        <Input
          type="number"
          min={0}
          defaultValue={searchParams.get("max") ?? ""}
          onBlur={(e) => set("max", e.target.value)}
          placeholder="Max $"
          className="w-20"
          aria-label="Maximum price"
        />
      </div>
    </div>
  );
}
