import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/auth", () => ({ auth: vi.fn() }));

import { auth } from "@/auth";
import { POST } from "@/app/api/admin/ai/description/route";
import { POST as createProductRoute } from "@/app/api/admin/products/route";
import { LIMITS, resetAllRateLimits } from "@/lib/rate-limit";
import { prisma } from "@/lib/prisma";

const PREFIX = "vitest-aidesc-";
const stamp = Date.now();
const mockedAuth = vi.mocked(auth as unknown as () => Promise<unknown>);
let admin: { id: string };
let customer: { id: string };
let categoryId: string;

const as = (u: { id: string } | null, role = "ADMIN") =>
  mockedAuth.mockResolvedValue(u ? { user: { id: u.id, name: "T", role } } : null);

const GENERATED = {
  title: "Midnight Oud Eau de Parfum 50ml",
  description: "Para one.\n\nPara two.",
  tags: ["oud", "woody", "unisex", "evening", "amber"],
  name: "Midnight Oud",
  brand: "Maison X",
  notes: ["Oud", "Amber"],
};
const SPECS = { name: "Midnight Oud", brand: "Maison X", sizeMl: 50, notes: ["Oud"] };

function request(opts: { image?: File | null; specs?: unknown } = {}) {
  const form = new FormData();
  const image =
    opts.image === undefined
      ? new File([new Uint8Array([1, 2, 3])], "bottle.png", { type: "image/png" })
      : opts.image;
  if (image) form.append("image", image);
  const specs = opts.specs === undefined ? SPECS : opts.specs;
  if (specs !== null) form.append("specs", typeof specs === "string" ? specs : JSON.stringify(specs));
  return new Request("http://localhost/api/admin/ai/description", { method: "POST", body: form });
}

function stubAi(impl: (url: string, init: RequestInit) => Promise<Response>) {
  const fn = vi.fn(impl);
  vi.stubGlobal("fetch", fn);
  return fn;
}

beforeAll(async () => {
  const mk = (tag: string, role: "ADMIN" | "CUSTOMER") =>
    prisma.user.create({
      data: { email: `${PREFIX}${tag}-${stamp}@example.com`, passwordHash: "x", role },
      select: { id: true },
    });
  admin = await mk("admin", "ADMIN");
  customer = await mk("customer", "CUSTOMER");
  categoryId = (await prisma.category.findFirstOrThrow()).id;
});
beforeEach(() => {
  resetAllRateLimits();
  as(admin);
});
afterEach(() => vi.unstubAllGlobals());
afterAll(async () => {
  await prisma.product.deleteMany({ where: { slug: { startsWith: PREFIX } } });
  await prisma.user.deleteMany({ where: { email: { startsWith: PREFIX } } });
  await prisma.$disconnect();
});

describe("POST /api/admin/ai/description", () => {
  it("forwards the photo and specs to the AI service and returns its result", async () => {
    const fn = stubAi(async () => Response.json(GENERATED));
    const res = await POST(request());
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(GENERATED);

    const [url, init] = fn.mock.calls[0];
    expect(String(url)).toMatch(/\/ai\/descriptions$/);
    expect(init.method).toBe("POST");
    const sent = init.body as FormData;
    expect((sent.get("image") as File).name).toBe("bottle.png");
    expect(JSON.parse(String(sent.get("specs")))).toMatchObject({ name: "Midnight Oud", sizeMl: 50 });
  });

  it("rejects signed-out users and customers without calling the AI service", async () => {
    const fn = stubAi(async () => Response.json(GENERATED));
    as(null);
    expect((await POST(request())).status).toBe(401);
    as(customer, "CUSTOMER");
    expect((await POST(request())).status).toBe(403);
    expect(fn).not.toHaveBeenCalled();
  });

  it("returns 400 when the photo is missing, the wrong type, or too big", async () => {
    const fn = stubAi(async () => Response.json(GENERATED));
    expect((await POST(request({ image: null }))).status).toBe(400);
    const gif = new File([new Uint8Array([1])], "a.gif", { type: "image/gif" });
    expect((await POST(request({ image: gif }))).status).toBe(400);
    const big = new File([new Uint8Array(5 * 1024 * 1024 + 1)], "big.png", { type: "image/png" });
    expect((await POST(request({ image: big }))).status).toBe(400);
    expect(fn).not.toHaveBeenCalled();
  });

  it("returns 400 for missing or invalid specs", async () => {
    stubAi(async () => Response.json(GENERATED));
    expect((await POST(request({ specs: null }))).status).toBe(400);
    expect((await POST(request({ specs: "not json" }))).status).toBe(400);
    expect((await POST(request({ specs: { sizeMl: 0 } }))).status).toBe(400);
  });

  it("accepts specs without a name, so the AI can read it from the photo", async () => {
    const fn = stubAi(async () => Response.json(GENERATED));
    const res = await POST(request({ specs: {} }));
    expect(res.status).toBe(200);
    expect((await res.json()).brand).toBe("Maison X");
    expect(JSON.parse(String((fn.mock.calls[0][1].body as FormData).get("specs")))).toMatchObject({ name: "" });
  });

  it("returns 503 when the AI service is unreachable", async () => {
    stubAi(async () => {
      throw new TypeError("fetch failed");
    });
    const res = await POST(request());
    expect(res.status).toBe(503);
    expect((await res.json()).error).toMatch(/not available/i);
  });

  it("returns 502 with a generic message when the AI service fails", async () => {
    stubAi(async () => Response.json({ error: "OpenAI request failed: X" }, { status: 502 }));
    vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await POST(request());
    expect(res.status).toBe(502);
    expect(JSON.stringify(await res.json())).not.toContain("OpenAI");
  });

  it("rate limits each admin", async () => {
    stubAi(async () => Response.json(GENERATED));
    for (let i = 0; i < LIMITS.aiGenerationsPerUser.limit; i++) {
      expect((await POST(request())).status).toBe(200);
    }
    const res = await POST(request());
    expect(res.status).toBe(429);
    expect(res.headers.get("Retry-After")).toBeTruthy();
  });

  it("integration: generate a description, then save the product with it", async () => {
    stubAi(async () => Response.json(GENERATED));
    const generated = await (await POST(request())).json();
    vi.unstubAllGlobals();

    const slug = `${PREFIX}${stamp}`;
    const res = await createProductRoute(
      new Request("http://localhost/api/admin/products", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "Midnight Oud",
          slug,
          brand: "Maison X",
          description: generated.description,
          notes: ["Oud"],
          sizeMl: 50,
          priceCents: 9900,
          costCents: 3000,
          stock: 3,
          gender: "unisex",
          categoryId,
          images: [{ url: "https://picsum.photos/seed/vitest/800/1000" }],
        }),
      }),
    );
    expect(res.status).toBe(201);
    const saved = await prisma.product.findUniqueOrThrow({ where: { slug } });
    expect(saved.description).toBe(GENERATED.description);
  });
});
