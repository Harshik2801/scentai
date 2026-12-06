/**
 * Cookie consent. Page-view tracking (the anonymous visitor id and the view log behind
 * demand-based pricing and viewer offers) is OFF until the visitor accepts. Strictly necessary
 * storage (the sign-in session and the cart in the browser) needs no consent.
 */
export const CONSENT_COOKIE = "scentai-consent";
export const CONSENT_MAX_AGE = 60 * 60 * 24 * 365; // one year, then the banner asks again

export type ConsentChoice = "accepted" | "declined";

/** The stored choice, or null when the visitor has not chosen (or the value is not valid). */
export function parseConsent(value: string | null | undefined): ConsentChoice | null {
  return value === "accepted" || value === "declined" ? value : null;
}

/** Read the choice from a `document.cookie` style string ("a=1; scentai-consent=accepted"). */
export function consentFromCookieString(cookieString: string): ConsentChoice | null {
  for (const part of cookieString.split(";")) {
    const [name, ...rest] = part.trim().split("=");
    if (name === CONSENT_COOKIE) return parseConsent(rest.join("="));
  }
  return null;
}
