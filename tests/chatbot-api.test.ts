import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/auth", () => ({ auth: vi.fn() }));

import { auth } from "@/auth";
import { POST as chatRoute } from "@/app/api/chatbot/route";
import { POST as reindexRoute } from "@/app/api/admin/chatbot/reindex/route";
import { GET as supportRoute } from "@/app/api/support-content/route";
import { faqs, policies } from "@/lib/data/support-content";
import { MAX_HISTORY_SENT } from "@/lib/chatbot";
import { LIMITS, resetAllRateLimits } from "@/lib/rate-limit";
import { prisma } from "@/lib/prisma";

const PREFIX = "vitest-chatbot-";
const stamp = Date.now();
const mockedAuth = vi.mocked(auth as unknown as () => Promise<unknown>);
let admin: { id: string };

const ANSWER = {
  answer: "Try Oud Noir.",
  sources: [{ id: "product:oud-noir", type: "product", title: "Oud Noir", url: "/products/oud-noir" }],
};

const chat = (body: unknown, ip = "10.0.0.1") =>
  chatRoute(
    new Request("http://localhost/api/chatbot", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-forwarded-for": ip },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );

function stubAi(impl: (url: string, init: RequestInit) => Promise<Response>) {
  const fn = vi.fn(impl);
  vi.stubGlobal("fetch", fn);
  return fn;
}

beforeAll(async () => {
  admin = await prisma.user.create({
    data: { email: `${PREFIX}admin-${stamp}@example.com`, passwordHash: "x", role: "ADMIN" },
    select: { id: true },
  });
});
afterAll(async () => {
  await prisma.user.deleteMany({ where: { email: { startsWith: PREFIX } } });
});
beforeEach(() => {
  resetAllRateLimits();
  mockedAuth.mockReset();
});
afterEach(() => vi.unstubAllGlobals());

describe("support content", () => {
  it("serves FAQs and policies", async () => {
    const body = await (await supportRoute()).json();
    expect(body.faqs).toHaveLength(faqs.length);
    expect(body.policies[0].sections.length).toBeGreaterThan(0);
  });

  it("uses unique ids, which become anchors and index keys", () => {
    const faqIds = faqs.map((f) => f.id);
    expect(new Set(faqIds).size).toBe(faqIds.length);
    expect(new Set(policies.map((p) => p.id)).size).toBe(policies.length);
    for (const p of policies) {
      expect(new Set(p.sections.map((s) => s.id)).size).toBe(p.sections.length);
    }
  });
});

describe("POST /api/chatbot", () => {
  it("forwards the question and returns the answer with sources", async () => {
    const fn = stubAi(async () => Response.json(ANSWER));
    const res = await chat({ message: "  Woody for men?  ", history: [{ role: "user", content: "hi" }] });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ...ANSWER, actions: [] });
    const [url, init] = fn.mock.calls[0];
    expect(String(url)).toMatch(/\/ai\/chatbot$/);
    expect(JSON.parse(String(init.body))).toEqual({
      message: "Woody for men?",
      history: [{ role: "user", content: "hi" }],
      account: { signedIn: false, orders: [] },
    });
  });

  it("sends only the most recent history", async () => {
    const fn = stubAi(async () => Response.json(ANSWER));
    const history = Array.from({ length: 30 }, (_, i) => ({
      role: i % 2 ? "assistant" : "user",
      content: `m${i}`,
    }));
    await chat({ message: "hello", history });
    const sent = JSON.parse(String(fn.mock.calls[0][1].body)).history;
    expect(sent).toHaveLength(MAX_HISTORY_SENT);
    expect(sent.at(-1).content).toBe("m29");
  });

  it.each([
    ["empty message", { message: "   " }],
    ["missing message", {}],
    ["too long", { message: "x".repeat(501) }],
    ["bad role", { message: "hi", history: [{ role: "system", content: "x" }] }],
    ["not JSON", "{nope"],
  ])("rejects %s with 400 and never calls the AI", async (_name, body) => {
    const fn = stubAi(async () => Response.json(ANSWER));
    const res = await chat(body);
    expect(res.status).toBe(400);
    expect(fn).not.toHaveBeenCalled();
  });

  it("answers 503 when the AI service is down, without leaking details", async () => {
    stubAi(async () => {
      throw new TypeError("fetch failed");
    });
    const res = await chat({ message: "hi" });
    expect(res.status).toBe(503);
    expect((await res.json()).error).toMatch(/unavailable/i);
  });

  it("answers 502 when the AI service fails or sends an unexpected shape", async () => {
    stubAi(async () => Response.json({ error: "OpenAI request failed: X" }, { status: 502 }));
    const failed = await chat({ message: "hi" });
    expect(failed.status).toBe(502);
    expect(JSON.stringify(await failed.json())).not.toContain("OpenAI");

    stubAi(async () => Response.json({ nonsense: true }));
    expect((await chat({ message: "hi" })).status).toBe(502);
  });

  it("rate limits each client separately", async () => {
    stubAi(async () => Response.json(ANSWER));
    for (let i = 0; i < LIMITS.chatbotPerIp.limit; i++) {
      expect((await chat({ message: "hi" }, "10.9.9.9")).status).toBe(200);
    }
    const blocked = await chat({ message: "hi" }, "10.9.9.9");
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get("Retry-After")).toBeTruthy();
    expect((await chat({ message: "hi" }, "10.8.8.8")).status).toBe(200);
  });
});

describe("POST /api/admin/chatbot/reindex", () => {
  it("needs an admin", async () => {
    const fn = stubAi(async () => Response.json({ indexed: {} }));
    mockedAuth.mockResolvedValue(null);
    expect((await reindexRoute()).status).toBe(401);
    mockedAuth.mockResolvedValue({ user: { id: admin.id, name: "T", role: "CUSTOMER" } });
    expect((await reindexRoute()).status).toBe(403);
    expect(fn).not.toHaveBeenCalled();
  });

  it("rebuilds the index for an admin", async () => {
    const indexed = { products: 3, faqs: 9, policies: 6 };
    const fn = stubAi(async () => Response.json({ indexed }));
    mockedAuth.mockResolvedValue({ user: { id: admin.id, name: "T", role: "ADMIN" } });
    const res = await reindexRoute();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ indexed });
    expect(String(fn.mock.calls[0][0])).toMatch(/\/ai\/chatbot\/reindex$/);
  });

  it("reports 503 when the AI service is down", async () => {
    stubAi(async () => {
      throw new TypeError("fetch failed");
    });
    mockedAuth.mockResolvedValue({ user: { id: admin.id, name: "T", role: "ADMIN" } });
    expect((await reindexRoute()).status).toBe(503);
  });
});
