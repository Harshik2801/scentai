/**
 * Coarse device class from the User-Agent header, for analytics only (views by device on the
 * pricing dashboard). It is never used to choose a price: every device sees the same price.
 * The header itself is not stored, only the class.
 */
export type Device = "mobile" | "tablet" | "desktop" | "unknown";

// Self-declared crawlers and command-line clients. ("Headless" browsers are not listed on
// purpose: browser tests report themselves that way.)
const BOT_RE = /bot|crawl|spider|slurp|curl|wget|python-requests|httpclient|lighthouse|preview/i;

export function isBot(userAgent: string | null | undefined): boolean {
  return !!userAgent && BOT_RE.test(userAgent);
}

export function detectDevice(userAgent: string | null | undefined): Device {
  if (!userAgent) return "unknown";
  if (/ipad|tablet|playbook|silk/i.test(userAgent) || (/android/i.test(userAgent) && !/mobile/i.test(userAgent))) {
    return "tablet";
  }
  if (/mobi|iphone|ipod|windows phone|blackberry/i.test(userAgent)) return "mobile";
  if (/windows|macintosh|mac os x|linux|cros|x11/i.test(userAgent)) return "desktop";
  return "unknown";
}
