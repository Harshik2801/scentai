import { afterEach, describe, expect, it, vi } from "vitest";
import { aiFetch, getAiHealth } from "@/lib/ai-client";

afterEach(() => vi.unstubAllGlobals());

function mockFetch(impl: () => Promise<Response>) {
  const fn = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(impl);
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

  describe("shared secret", () => {
    afterEach(() => {
      delete process.env.AI_SERVICE_API_KEY;
    });

    it("sends X-API-Key when AI_SERVICE_API_KEY is set, and never puts it in the URL", async () => {
      process.env.AI_SERVICE_API_KEY = "s3cret";
      const fn = mockFetch(async () => Response.json({ ok: true }));
      await aiFetch("/ai/pricing/suggest", { method: "POST", body: { a: 1 } });
      const [url, init] = fn.mock.calls[0] as [string, RequestInit];
      expect((init.headers as Record<string, string>)["X-API-Key"]).toBe("s3cret");
      expect((init.headers as Record<string, string>)["Content-Type"]).toBe("application/json");
      expect(String(url)).not.toContain("s3cret");
    });

    it("sends the key with file uploads and leaves Content-Type to the browser", async () => {
      process.env.AI_SERVICE_API_KEY = "s3cret";
      const fn = mockFetch(async () => Response.json({ ok: true }));
      await aiFetch("/ai/descriptions", { method: "POST", body: new FormData() });
      const init = fn.mock.calls[0][1] as RequestInit;
      expect((init.headers as Record<string, string>)["X-API-Key"]).toBe("s3cret");
      expect((init.headers as Record<string, string>)["Content-Type"]).toBeUndefined();
    });

    it("sends no key header when none is configured", async () => {
      delete process.env.AI_SERVICE_API_KEY;
      const fn = mockFetch(async () => Response.json({ ok: true }));
      await aiFetch("/ai/health");
      const init = fn.mock.calls[0][1] as RequestInit;
      expect((init.headers as Record<string, string>)["X-API-Key"]).toBeUndefined();
    });

    it("reports a rejected key as an error and logs how to fix it", async () => {
      const spy = vi.spyOn(console, "error").mockImplementation(() => {});
      mockFetch(async () => Response.json({ error: "Unauthorized." }, { status: 401 }));
      const res = await aiFetch("/ai/health");
      expect(res).toEqual({ ok: false, error: "Unauthorized.", status: 401 });
      expect(spy.mock.calls[0][0]).toMatch(/AI_SERVICE_API_KEY/);
      spy.mockRestore();
    });
  });
});
