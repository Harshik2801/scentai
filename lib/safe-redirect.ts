/**
 * Turn an untrusted `callbackUrl` into a same-site path, or "/".
 *
 * Without this, /login?callbackUrl=https://evil.example would send the user to another site
 * right after they sign in (an open redirect, useful for phishing). Parsing with URL also
 * catches tricks such as "//evil.example", "/\evil.example" and "javascript:..." because
 * they resolve to a different origin. Absolute URLs on our own origin (the /admin gate sends
 * those) are reduced to their path.
 */
export function safeCallbackUrl(value: string | null | undefined, origin: string): string {
  if (!value) return "/";
  try {
    const url = new URL(value, origin);
    if (url.origin !== origin) return "/";
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return "/";
  }
}
