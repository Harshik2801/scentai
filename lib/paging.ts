/** Server-side paging helpers (the database returns one page at a time). */

export const DEFAULT_PAGE_SIZE = 5;

/** Read ?page= from the query string: a whole number of 1 or more, otherwise 1. */
export function parsePageParam(raw: string | string[] | undefined): number {
  const value = Array.isArray(raw) ? raw[0] : raw;
  const n = Number.parseInt(value ?? "", 10);
  return Number.isFinite(n) && n >= 1 && /^\d+$/.test(value ?? "") ? Math.min(n, 100_000) : 1;
}

export type PageInfo = {
  page: number; // the page being shown, 1-based, never beyond the last page
  pages: number; // total pages (at least 1)
  total: number;
  pageSize: number;
  skip: number;
  /** 1-based position of the first and last item shown, 0 when the list is empty. */
  from: number;
  to: number;
};

/**
 * Work out which page to show. A page beyond the end (a bookmark to page 9 after reviews were
 * deleted) is moved back to the last page instead of showing an empty list.
 */
export function pageInfo(requested: number, total: number, pageSize = DEFAULT_PAGE_SIZE): PageInfo {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(Math.max(1, requested), pages);
  const skip = (page - 1) * pageSize;
  const shown = Math.max(0, Math.min(pageSize, total - skip));
  return { page, pages, total, pageSize, skip, from: shown ? skip + 1 : 0, to: skip + shown };
}
