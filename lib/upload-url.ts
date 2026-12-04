/** Pure helpers for upload URLs (no Node APIs, so validation and client code can import them). */
export const UPLOAD_URL_PREFIX = "/api/uploads/";

/** Only names we generate ourselves: a UUID plus an allowed extension (blocks "../" tricks). */
export const UPLOAD_NAME_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$/;

/** True for URL paths made by the upload route, e.g. /api/uploads/<uuid>.jpg */
export function isUploadUrl(url: string) {
  return url.startsWith(UPLOAD_URL_PREFIX) && UPLOAD_NAME_RE.test(url.slice(UPLOAD_URL_PREFIX.length));
}
