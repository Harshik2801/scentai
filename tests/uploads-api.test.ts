import os from "node:os";
import path from "node:path";
import { mkdtempSync, rmSync, readdirSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/auth", () => ({ auth: vi.fn() }));

import { auth } from "@/auth";
import { POST as uploadRoute } from "@/app/api/admin/uploads/route";
import { GET as serveRoute } from "@/app/api/uploads/[name]/route";
import { POST as createProductRoute } from "@/app/api/admin/products/route";
import { isUploadUrl } from "@/lib/upload-url";
import { sniffImage } from "@/lib/uploads";
import { resetAllRateLimits } from "@/lib/rate-limit";
import { prisma } from "@/lib/prisma";

const PREFIX = "vitest-upload-";
const stamp = Date.now();
const mockedAuth = vi.mocked(auth as unknown as () => Promise<unknown>);
const uploadDir = mkdtempSync(path.join(os.tmpdir(), "scentai-uploads-"));
let admin: { id: string };
let customer: { id: string };
let categoryId: string;

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);
const JPG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
const WEBP = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50, 1]);

const as = (u: { id: string } | null, role = "ADMIN") =>
  mockedAuth.mockResolvedValue(u ? { user: { id: u.id, name: "T", role } } : null);

function uploadRequest(file: File | null) {
  const form = new FormData();
  if (file) form.append("image", file);
  return new Request("http://localhost/api/admin/uploads", { method: "POST", body: form });
}
const png = (bytes = PNG, name = "a.png", type = "image/png") => new File([bytes], name, { type });
const named = (name: string) => ({ params: Promise.resolve({ name }) });

beforeAll(async () => {
  process.env.UPLOAD_DIR = uploadDir;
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
afterAll(async () => {
  delete process.env.UPLOAD_DIR;
  rmSync(uploadDir, { recursive: true, force: true });
  await prisma.product.deleteMany({ where: { slug: { startsWith: PREFIX } } });
  await prisma.user.deleteMany({ where: { email: { startsWith: PREFIX } } });
  await prisma.$disconnect();
});

describe("sniffImage", () => {
  it("recognises JPEG, PNG and WebP by their first bytes", () => {
    expect(sniffImage(JPG)?.ext).toBe("jpg");
    expect(sniffImage(PNG)?.ext).toBe("png");
    expect(sniffImage(WEBP)?.ext).toBe("webp");
  });
  it("rejects everything else, including an empty file", () => {
    expect(sniffImage(new TextEncoder().encode("<svg onload=alert(1)>"))).toBeNull();
    expect(sniffImage(new Uint8Array([]))).toBeNull();
  });
});

describe("POST /api/admin/uploads and GET /api/uploads/[name]", () => {
  it("saves an image and serves it back with the right headers", async () => {
    const res = await uploadRoute(uploadRequest(png()));
    expect(res.status).toBe(201);
    const { url } = (await res.json()) as { url: string };
    expect(isUploadUrl(url)).toBe(true);

    const served = await serveRoute(new Request("http://localhost" + url), named(url.split("/").pop()!));
    expect(served.status).toBe(200);
    expect(served.headers.get("Content-Type")).toBe("image/png");
    expect(served.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(new Uint8Array(await served.arrayBuffer())).toEqual(PNG);
  });

  it("decides the type from the bytes, not from the name or declared type", async () => {
    const res = await uploadRoute(uploadRequest(png(JPG, "photo.png", "image/png")));
    const { url } = (await res.json()) as { url: string };
    expect(url.endsWith(".jpg")).toBe(true);
  });

  it("rejects non-images even when they claim to be images", async () => {
    const fake = new File([new TextEncoder().encode("<script>alert(1)</script>")], "x.png", {
      type: "image/png",
    });
    const before = readdirSync(uploadDir).length;
    expect((await uploadRoute(uploadRequest(fake))).status).toBe(400);
    expect(readdirSync(uploadDir).length).toBe(before); // nothing was written
  });

  it("rejects a missing, empty or oversized file", async () => {
    expect((await uploadRoute(uploadRequest(null))).status).toBe(400);
    expect((await uploadRoute(uploadRequest(png(new Uint8Array([]))))).status).toBe(400);
    const big = new Uint8Array(5 * 1024 * 1024 + 1);
    big.set(PNG);
    expect((await uploadRoute(uploadRequest(png(big)))).status).toBe(400);
  });

  it("is admin only", async () => {
    as(null);
    expect((await uploadRoute(uploadRequest(png()))).status).toBe(401);
    as(customer, "CUSTOMER");
    expect((await uploadRoute(uploadRequest(png()))).status).toBe(403);
  });

  it("does not serve unknown names or path tricks", async () => {
    for (const name of ["missing.png", "../../.env", "..%2F..%2Fpackage.json", "x.jpg"]) {
      const res = await serveRoute(new Request("http://localhost/x"), named(name));
      expect(res.status).toBe(404);
    }
    const unknownUuid = "123e4567-e89b-42d3-a456-426614174000.png";
    expect((await serveRoute(new Request("http://localhost/x"), named(unknownUuid))).status).toBe(404);
  });
});

describe("saving a product with an uploaded photo", () => {
  const body = (slug: string, url: string) => ({
    name: "Upload Test",
    slug,
    brand: "Test House",
    description: "A perfume created by the upload tests.",
    notes: ["Rose"],
    sizeMl: 50,
    priceCents: 9900,
    costCents: 3000,
    stock: 1,
    gender: "unisex",
    categoryId,
    images: [{ url }],
  });
  const create = (b: unknown) =>
    createProductRoute(
      new Request("http://localhost/api/admin/products", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(b),
      }),
    );

  it("accepts an uploaded photo URL and still rejects other hosts and paths", async () => {
    const { url } = (await (await uploadRoute(uploadRequest(png()))).json()) as { url: string };
    expect((await create(body(`${PREFIX}ok-${stamp}`, url))).status).toBe(201);

    for (const bad of [
      "https://evil.example.com/a.jpg",
      "/api/uploads/../../secret.png",
      "/api/uploads/not-a-uuid.png",
      "/etc/passwd",
    ]) {
      expect((await create(body(`${PREFIX}bad-${stamp}`, bad))).status).toBe(400);
    }
  });
});
