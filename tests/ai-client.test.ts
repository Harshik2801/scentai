import { afterEach, describe, expect, it, vi } from "vitest";
import { aiFetch, getAiHealth } from "@/lib/ai-client";

afterEach(() => vi.unstubAllGlobals());

function mockFetch(impl: () => Promise<Response>) {
  const fn = vi.fn<(url: string) => Promise<Response>>(impl);
  vi.stubGlobal("fetch", fn);
  return fn;
}

describe("ai-client", () => {
  it("returns data on success", async () => {
    const fn = mockFetch(async () =>
      Response.json({ status: "ok", openai_connected: true }),
    );
    const res = await getAiHealth();
    expect(res).toEqual({ ok: true, data: { status: "ok", openai_connected: true } });
    expect(String(fn.mock.calls[0][0])).toMatch(/\/ai\/health$/);
  });

  it("handles a connection error without throwing", async () => {
    mockFetch(async () => {
      throw new TypeError("fetch failed");
    });
    const res = await aiFetch("/ai/health");
    expect(res).toEqual({ ok: false, error: "AI service is unreachable", status: 0 });
  });

  it("reports a timeout", async () => {
    mockFetch(async () => {
      throw new DOMException("timed out", "TimeoutError");
    });
    const res = await aiFetch("/ai/health");
    expect(res).toMatchObject({ ok: false, error: "AI service timed out", status: 0 });
  });

  it("passes through the service error message and status", async () => {
    mockFetch(async () => Response.json({ error: "OpenAI down" }, { status: 503 }));
    const res = await aiFetch("/ai/health");
    expect(res).toEqual({ ok: false, error: "OpenAI down", status: 503 });
  });

  it("handles a non-JSON error response", async () => {
    mockFetch(async () => new Response("<html>Bad gateway</html>", { status: 502 }));
    const res = await aiFetch("/ai/health");
    expect(res).toEqual({ ok: false, error: "AI service returned 502", status: 502 });
  });
});
