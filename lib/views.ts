/** Shared constants for page-view tracking (see app/api/products/[slug]/view/route.ts). */

/** Name of the anonymous visitor cookie. It holds a random id and nothing else. */
export const VISITOR_COOKIE = "sid";
export const VISITOR_COOKIE_MAX_AGE = 60 * 60 * 24 * 180; // 180 days
/** The same visitor opening the same page again within this time counts once (reloads, double fires). */
export const VIEW_DEDUPE_MS = 60 * 1000;
export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
