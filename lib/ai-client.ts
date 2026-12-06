/**
 * Server-side fetch wrapper for the Python AI service (FastAPI).
 *
 * Use it only from server code (route handlers, server actions) so the service URL
 * stays private. It never throws: callers get `{ ok: true, data }` or
 * `{ ok: false, error, status }`, so a down AI service cannot crash a page.
 */
export type AiResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string; status: number };

export type AiHealth = {
  status: "ok" | "degraded";
  openai_connected: boolean;
  detail?: string | null;
};

// 127.0.0.1, not "localhost": Node may resolve localhost to IPv6 (::1) while uvicorn
// listens on IPv4 only, which gives ECONNREFUSED.
const DEFAULT_URL = "http://127.0.0.1:8000";
const DEFAULT_TIMEOUT_MS = 30_000;

type Options = {
  method?: "GET" | "POST";
  /** JSON body, or FormData for file uploads (do not set Content-Type yourself). */
  body?: unknown;
  timeoutMs?: number;
};

/** status 0 = never got an HTTP response (service down, timeout, bad JSON). */
export async function aiFetch<T>(path: string, options: Options = {}): Promise<AiResult<T>> {
  const baseUrl = (process.env.AI_SERVICE_URL || DEFAULT_URL).replace(/\/+$/, "");
  const { method = "GET", body, timeoutMs = DEFAULT_TIMEOUT_MS } = options;
  const isForm = typeof FormData !== "undefined" && body instanceof FormData;

  // Shared secret: the AI service only answers callers that send it. Server code only, so it
  // never reaches the browser. Empty in local development when the service is left open.
  const apiKey = process.env.AI_SERVICE_API_KEY;
  const headers: Record<string, string> = {};
  if (apiKey) headers["X-API-Key"] = apiKey;
  if (body !== undefined && !isForm) headers["Content-Type"] = "application/json";

  try {
    const res = await fetch(`${baseUrl}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : isForm ? (body as FormData) : JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
      cache: "no-store",
    });

    const json = await res.json().catch(() => null);
    if (res.status === 401) {
      console.error("[ai-client] the AI service refused the request: check that AI_SERVICE_API_KEY is the same in both .env files.");
    }
    if (!res.ok) {
      const message =
        json && typeof json === "object" && "error" in json && typeof json.error === "string"
          ? json.error
          : `AI service returned ${res.status}`;
      return { ok: false, error: message, status: res.status };
    }
    if (json === null) return { ok: false, error: "AI service returned invalid JSON", status: 0 };
    return { ok: true, data: json as T };
  } catch (err) {
    const timedOut = err instanceof Error && err.name === "TimeoutError";
    return {
      ok: false,
      error: timedOut ? "AI service timed out" : "AI service is unreachable",
      status: 0,
    };
  }
}

export function getAiHealth(): Promise<AiResult<AiHealth>> {
  return aiFetch<AiHealth>("/ai/health", { timeoutMs: 10_000 });
}
