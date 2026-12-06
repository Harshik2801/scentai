import os from "node:os";
import path from "node:path";
import { existsSync, mkdtempSync, readdirSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  DeleteObjectCommand,
  GetObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
} from "@aws-sdk/client-s3";

vi.mock("@/auth", () => ({ auth: vi.fn() }));

import { auth } from "@/auth";
import { DELETE as deleteProductRoute, PATCH as patchProductRoute } from "@/app/api/admin/products/[id]/route";
import { GET as serveRoute } from "@/app/api/uploads/[name]/route";
import { deleteUnusedUploads, sweepOrphanUploads } from "@/lib/upload-cleanup";
import { LocalStorage, S3Storage, getStorage, missingS3Settings, uploadDir } from "@/lib/storage";
import { readUpload, saveUpload, sniffImage } from "@/lib/uploads";
import { resetAllRateLimits } from "@/lib/rate-limit";
import { prisma } from "@/lib/prisma";

const PREFIX = "vitest-storage-";
const stamp = Date.now();
const dir = mkdtempSync(path.join(os.tmpdir(), "scentai-storage-"));
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
const mockedAuth = vi.mocked(auth as unknown as () => Promise<unknown>);
const NAME_A = "11111111-1111-4111-8111-111111111111.png";
const NAME_B = "22222222-2222-4222-8222-222222222222.jpg";
const NAME_C = "33333333-3333-4333-8333-333333333333.webp";
const DAY = 24 * 3_600_000;

beforeAll(() => {
  process.env.UPLOAD_DIR = dir;
});
afterAll(() => {
  delete process.env.UPLOAD_DIR;
  rmSync(dir, { recursive: true, force: true });
});

/* ------------------------------------------------------------- local driver */

describe("LocalStorage", () => {
  const store = new LocalStorage(() => dir);

  it("stores, reads, lists and deletes a file", async () => {
    await store.put(NAME_A, PNG, "image/png");
    const got = await store.get(NAME_A);
    expect(got?.mime).toBe("image/png");
    expect(new Uint8Array(got!.data)).toEqual(PNG);
    expect((await store.list()).map((e) => e.name)).toContain(NAME_A);
    await store.delete(NAME_A);
    expect(await store.get(NAME_A)).toBeNull();
    await store.delete(NAME_A); // deleting twice is fine
  });

  it("refuses names it did not generate (no path tricks)", async () => {
    for (const bad of ["../../.env", "..\\secret.png", "a.png", `${NAME_A}/../x`, "/etc/passwd", ""]) {
      expect(await store.get(bad)).toBeNull();
      await expect(store.put(bad, PNG, "image/png")).rejects.toThrow(/Invalid upload name/);
      await expect(store.delete(bad)).rejects.toThrow(/Invalid upload name/);
    }
  });

  it("lists only its own files and returns nothing for a folder that does not exist", async () => {
    writeFileSync(path.join(dir, "notes.txt"), "not an upload");
    await store.put(NAME_B, PNG, "image/jpeg");
    const names = (await store.list()).map((e) => e.name);
    expect(names).toContain(NAME_B);
    expect(names).not.toContain("notes.txt");
    await store.delete(NAME_B);
    expect(await new LocalStorage(() => path.join(dir, "nope")).list()).toEqual([]);
  });
});

/* ------------------------------------------------------------- S3 driver (fake client) */

/** An in-memory stand-in for the S3 client: understands the four commands the driver uses. */
function fakeS3(pageSize = 1000) {
  const objects = new Map<string, { body: Uint8Array; type?: string; cache?: string; at: Date }>();
  const sent: unknown[] = [];
  const client = {
    async send(command: unknown) {
      sent.push(command);
      if (command instanceof PutObjectCommand) {
        const i = command.input;
        objects.set(i.Key!, { body: i.Body as Uint8Array, type: i.ContentType, cache: i.CacheControl, at: new Date() });
        return {};
      }
      if (command instanceof GetObjectCommand) {
        const o = objects.get(command.input.Key!);
        if (!o) throw Object.assign(new Error("missing"), { name: "NoSuchKey", $metadata: { httpStatusCode: 404 } });
        return { Body: { transformToByteArray: async () => o.body } };
      }
      if (command instanceof DeleteObjectCommand) {
        objects.delete(command.input.Key!);
        return {};
      }
      if (command instanceof ListObjectsV2Command) {
        const keys = [...objects.keys()].filter((k) => k.startsWith(command.input.Prefix ?? "")).sort();
        const start = command.input.ContinuationToken ? Number(command.input.ContinuationToken) : 0;
        const slice = keys.slice(start, start + pageSize);
        const more = start + pageSize < keys.length;
        return {
          Contents: slice.map((Key) => ({ Key, LastModified: objects.get(Key)!.at })),
          IsTruncated: more,
          NextContinuationToken: more ? String(start + pageSize) : undefined,
        };
      }
      throw new Error("unexpected command");
    },
  };
  const commands = { PutObjectCommand, GetObjectCommand, DeleteObjectCommand, ListObjectsV2Command };
  return { objects, sent, driver: new S3Storage(client, commands, "bucket", "uploads/") };
}

describe("S3Storage (against a fake client)", () => {
  it("puts objects under the prefix with type and a long cache lifetime", async () => {
    const { driver, objects } = fakeS3();
    await driver.put(NAME_A, PNG, "image/png");
    const stored = objects.get(`uploads/${NAME_A}`)!;
    expect(stored.type).toBe("image/png");
    expect(stored.cache).toContain("immutable");
    expect(new Uint8Array(stored.body)).toEqual(PNG);
  });

  it("reads back the bytes, and treats a missing object as null (not an error)", async () => {
    const { driver } = fakeS3();
    await driver.put(NAME_B, PNG, "image/jpeg");
    const got = await driver.get(NAME_B);
    expect(got?.mime).toBe("image/jpeg");
    expect(new Uint8Array(got!.data)).toEqual(PNG);
    expect(await driver.get(NAME_C)).toBeNull();
  });

  it("lets real storage failures through, so a broken bucket is not shown as 'file missing'", async () => {
    const broken = new S3Storage(
      { send: async () => Promise.reject(Object.assign(new Error("denied"), { name: "AccessDenied", $metadata: { httpStatusCode: 403 } })) },
      { PutObjectCommand, GetObjectCommand, DeleteObjectCommand, ListObjectsV2Command },
      "bucket",
    );
    await expect(broken.get(NAME_A)).rejects.toThrow("denied");
  });

  it("deletes, and lists across several pages of results", async () => {
    const { driver } = fakeS3(2); // two keys per page
    for (const n of [NAME_A, NAME_B, NAME_C]) await driver.put(n, PNG, "image/png");
    expect((await driver.list()).map((e) => e.name).sort()).toEqual([NAME_A, NAME_B, NAME_C]);
    await driver.delete(NAME_B);
    expect((await driver.list()).map((e) => e.name)).not.toContain(NAME_B);
  });

  it("refuses names it did not generate", async () => {
    const { driver, sent } = fakeS3();
    expect(await driver.get("../x.png")).toBeNull();
    await expect(driver.put("../x.png", PNG, "image/png")).rejects.toThrow(/Invalid upload name/);
    await expect(driver.delete("a/b.png")).rejects.toThrow(/Invalid upload name/);
    expect(sent).toHaveLength(0); // nothing was sent to the bucket
  });
});

describe("choosing the driver", () => {
  const saved = { ...process.env };
  afterEach(() => {
    for (const k of ["STORAGE_DRIVER", "S3_BUCKET", "S3_REGION", "S3_ACCESS_KEY_ID", "S3_SECRET_ACCESS_KEY", "S3_ENDPOINT"]) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
  });

  it("uses local disk by default, and saveUpload / readUpload go through it", async () => {
    delete process.env.STORAGE_DRIVER;
    expect(await getStorage()).toBeInstanceOf(LocalStorage);
    const url = await saveUpload(PNG, sniffImage(PNG)!);
    expect(url).toMatch(/^\/api\/uploads\/[0-9a-f-]{36}\.png$/);
    const name = url.split("/").pop()!;
    expect(existsSync(path.join(uploadDir(), name))).toBe(true);
    expect((await readUpload(name))?.mime).toBe("image/png");
    expect(await readUpload("../../etc/passwd")).toBeNull();
  });

  it("creates the S3 driver when configured, and says exactly what is missing when it is not", async () => {
    process.env.STORAGE_DRIVER = "s3";
    for (const k of ["S3_BUCKET", "S3_REGION", "S3_ACCESS_KEY_ID", "S3_SECRET_ACCESS_KEY"]) delete process.env[k];
    expect(missingS3Settings()).toEqual(["S3_BUCKET", "S3_REGION", "S3_ACCESS_KEY_ID", "S3_SECRET_ACCESS_KEY"]);
    await expect(getStorage()).rejects.toThrow(/S3_BUCKET, S3_REGION, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY/);

    Object.assign(process.env, {
      S3_BUCKET: "photos", S3_REGION: "eu-west-1", S3_ACCESS_KEY_ID: "id", S3_SECRET_ACCESS_KEY: "secret",
    });
    expect(missingS3Settings()).toEqual([]);
    expect(await getStorage()).toBeInstanceOf(S3Storage);
  });

  it("rejects an unknown driver name", async () => {
    process.env.STORAGE_DRIVER = "ftp";
    await expect(getStorage()).rejects.toThrow(/Unknown STORAGE_DRIVER/);
  });
});

describe("GET /api/uploads/[name] when storage fails", () => {
  it("answers 502, not a misleading 404", async () => {
    process.env.STORAGE_DRIVER = "s3";
    for (const k of ["S3_BUCKET", "S3_REGION", "S3_ACCESS_KEY_ID", "S3_SECRET_ACCESS_KEY"]) delete process.env[k];
    vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await serveRoute(new Request("http://localhost/x"), { params: Promise.resolve({ name: NAME_A }) });
    expect(res.status).toBe(502);
    delete process.env.STORAGE_DRIVER;
    vi.restoreAllMocks();
  });
});

/* ------------------------------------------------------------- cleanup */

describe("photo cleanup", () => {
  let category: { id: string };
  const created: string[] = [];
  const url = (name: string) => `/api/uploads/${name}`;
  const exists = (name: string) => existsSync(path.join(dir, name));
  const putFile = async (name: string, ageMs = 0) => {
    await new LocalStorage(() => dir).put(name, PNG, "image/png");
    if (ageMs) {
      const t = new Date(Date.now() - ageMs);
      utimesSync(path.join(dir, name), t, t);
    }
  };
  const makeProduct = async (tag: string, urls: string[]) => {
    const p = await prisma.product.create({
      data: {
        slug: `${PREFIX}${tag}-${stamp}`,
        name: `Storage ${tag}`,
        brand: "Test House",
        description: "Created by the storage tests.",
        notes: ["Rose"],
        sizeMl: 50,
        priceCents: 9_900,
        costCents: 3_000,
        stock: 1,
        genderOption: { connect: { slug: "unisex" } },
        category: { connect: { id: category.id } },
        images: { create: urls.map((u) => ({ url: u })) },
      },
      select: { id: true },
    });
    created.push(p.id);
    return p;
  };

  beforeAll(async () => {
    category = await prisma.category.findFirstOrThrow();
  });
  beforeEach(async () => {
    // Start from an empty folder: other tests in this file leave files behind, and the sweep
    // looks at everything in the folder.
    for (const n of readdirSync(dir)) rmSync(path.join(dir, n), { force: true });
    await prisma.product.deleteMany({ where: { slug: { startsWith: PREFIX } } });
    resetAllRateLimits();
  });
  afterAll(async () => {
    await prisma.product.deleteMany({ where: { slug: { startsWith: PREFIX } } });
    await prisma.$disconnect();
  });

  it("deleteUnusedUploads removes only files that no product image uses", async () => {
    await putFile(NAME_A);
    await putFile(NAME_B);
    await makeProduct("keeper", [url(NAME_B)]);
    const removed = await deleteUnusedUploads([
      url(NAME_A), url(NAME_B), url(NAME_A), "https://picsum.photos/seed/x/10/10", "/api/uploads/../../x.png",
    ]);
    expect(removed).toBe(1);
    expect(exists(NAME_A)).toBe(false);
    expect(exists(NAME_B)).toBe(true); // still shown on a product
  });

  it("never throws when storage fails (a product edit must not be undone by cleanup)", async () => {
    await putFile(NAME_A);
    process.env.STORAGE_DRIVER = "s3";
    for (const k of ["S3_BUCKET", "S3_REGION", "S3_ACCESS_KEY_ID", "S3_SECRET_ACCESS_KEY"]) delete process.env[k];
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(deleteUnusedUploads([url(NAME_A)])).resolves.toBe(0);
    expect(err).toHaveBeenCalled();
    delete process.env.STORAGE_DRIVER;
    vi.restoreAllMocks();
    expect(exists(NAME_A)).toBe(true);
  });

  it("deleting a product deletes its uploaded photos, but not a photo another product shares", async () => {
    await putFile(NAME_A);
    await putFile(NAME_B);
    const doomed = await makeProduct("doomed", [url(NAME_A), url(NAME_B), "https://picsum.photos/seed/a/10/10"]);
    await makeProduct("sharer", [url(NAME_B)]);
    mockedAuth.mockResolvedValue({ user: { id: (await adminId()), name: "A", role: "ADMIN" } });
    const res = await deleteProductRoute(new Request("http://localhost/x", { method: "DELETE" }), {
      params: Promise.resolve({ id: doomed.id }),
    });
    expect(res.status).toBe(200);
    expect(exists(NAME_A)).toBe(false);
    expect(exists(NAME_B)).toBe(true);
  });

  it("replacing a product's photos deletes the ones that were dropped", async () => {
    await putFile(NAME_A);
    await putFile(NAME_B);
    await putFile(NAME_C);
    const product = await makeProduct("edit", [url(NAME_A), url(NAME_B)]);
    mockedAuth.mockResolvedValue({ user: { id: await adminId(), name: "A", role: "ADMIN" } });
    const res = await patchProductRoute(
      new Request("http://localhost/x", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ images: [{ url: url(NAME_B) }, { url: url(NAME_C) }] }),
      }),
      { params: Promise.resolve({ id: product.id }) },
    );
    expect(res.status).toBe(200);
    expect(exists(NAME_A)).toBe(false); // dropped
    expect(exists(NAME_B)).toBe(true); // kept
    expect(exists(NAME_C)).toBe(true); // new
  });

  it("editing other fields leaves the photos alone", async () => {
    await putFile(NAME_A);
    const product = await makeProduct("rename", [url(NAME_A)]);
    mockedAuth.mockResolvedValue({ user: { id: await adminId(), name: "A", role: "ADMIN" } });
    const res = await patchProductRoute(
      new Request("http://localhost/x", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ stock: 4 }),
      }),
      { params: Promise.resolve({ id: product.id }) },
    );
    expect(res.status).toBe(200);
    expect(exists(NAME_A)).toBe(true);
  });

  it("sweepOrphanUploads removes old unused files, keeps recent ones and used ones, and supports a dry run", async () => {
    await putFile(NAME_A, 3 * DAY); // old, unused: orphan
    await putFile(NAME_B, 3 * DAY); // old, used
    await putFile(NAME_C, 60_000); // unused but uploaded a minute ago: the form may still be open
    await makeProduct("used", [url(NAME_B)]);

    const dry = await sweepOrphanUploads({ dryRun: true });
    expect(dry.deleted).toEqual([NAME_A]);
    expect(exists(NAME_A)).toBe(true); // a dry run changes nothing

    const real = await sweepOrphanUploads();
    expect(real).toMatchObject({ used: 1, tooNew: 1, deleted: [NAME_A] });
    expect(exists(NAME_A)).toBe(false);
    expect(exists(NAME_B)).toBe(true);
    expect(exists(NAME_C)).toBe(true);

    const eager = await sweepOrphanUploads({ olderThanMs: 0 });
    expect(eager.deleted).toEqual([NAME_C]); // with no age limit the recent orphan goes too
  });
});

async function adminId() {
  const email = `${PREFIX}admin-${stamp}@example.com`;
  const existing = await prisma.user.findUnique({ where: { email }, select: { id: true } });
  if (existing) return existing.id;
  return (await prisma.user.create({ data: { email, passwordHash: "x", role: "ADMIN" }, select: { id: true } })).id;
}

afterAll(async () => {
  await prisma.user.deleteMany({ where: { email: { startsWith: PREFIX } } });
});
