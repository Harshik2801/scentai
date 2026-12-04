import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/auth", () => ({ auth: vi.fn() }));

import { auth } from "@/auth";
import { POST as addOption } from "@/app/api/admin/options/[list]/route";
import { DELETE as deleteOptionRoute, PATCH as renameOptionRoute } from "@/app/api/admin/options/[list]/[key]/route";
import { POST as createProduct } from "@/app/api/admin/products/route";
import { POST as addFeatured } from "@/app/api/admin/featured/route";
import { getCategories, getFeatured, getProductBySlug } from "@/lib/products";
import { listOptions, slugifyOption } from "@/lib/admin/options";
import { resetAllRateLimits } from "@/lib/rate-limit";
import { prisma } from "@/lib/prisma";

const PREFIX = "vitest-opt-";
const stamp = Date.now().toString(36);
const mockedAuth = vi.mocked(auth as unknown as () => Promise<unknown>);
let admin: { id: string };

const req = (method: string, body?: unknown) =>
  new Request("http://localhost/api/admin/options/x", {
    method,
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
const add = (list: string, name: unknown) =>
  addOption(req("POST", { name }), { params: Promise.resolve({ list }) });
const rename = (list: string, key: string, name: string) =>
  renameOptionRoute(req("PATCH", { name }), { params: Promise.resolve({ list, key }) });
const remove = (list: string, key: string) =>
  deleteOptionRoute(req("DELETE"), { params: Promise.resolve({ list, key }) });
const optionOf = async (res: Response) =>
  ((await res.json()) as { option: { value: string; label: string } }).option;

beforeAll(async () => {
  admin = await prisma.user.create({
    data: { email: `${PREFIX}${stamp}@example.com`, passwordHash: "x", role: "ADMIN" },
    select: { id: true },
  });
});

beforeEach(() => {
  resetAllRateLimits();
  mockedAuth.mockResolvedValue({ user: { id: admin.id, role: "ADMIN" } });
});

afterAll(async () => {
  // Order matters: rows that use an option first, then the options.
  await prisma.featuredProduct.deleteMany({ where: { tag: { startsWith: "VITEST_OPT" } } });
  await prisma.product.deleteMany({ where: { slug: { startsWith: PREFIX } } });
  await prisma.category.deleteMany({ where: { slug: { startsWith: PREFIX } } });
  await prisma.gender.deleteMany({ where: { slug: { startsWith: PREFIX } } });
  await prisma.featuredTag.deleteMany({ where: { slug: { startsWith: "VITEST_OPT" } } });
  await prisma.user.deleteMany({ where: { email: { startsWith: PREFIX } } });
  await prisma.$disconnect();
});

describe("access and input", () => {
  it("guests get 401 and customers 403 on all option routes", async () => {
    for (const [session, status] of [
      [null, 401],
      [{ user: { id: "someone", role: "CUSTOMER" } }, 403],
    ] as const) {
      mockedAuth.mockResolvedValue(session);
      expect((await add("category", "Nope")).status).toBe(status);
      expect((await rename("gender", "men", "Nope")).status).toBe(status);
      expect((await remove("tag", "NEW_LAUNCH")).status).toBe(status);
    }
  });

  it("404 for an unknown list; 400 for bad names; reserved names are refused", async () => {
    expect((await add("colour", "Blue")).status).toBe(404);
    expect((await remove("colour", "x")).status).toBe(404);
    for (const bad of ["", " a ", "!!!", "x".repeat(41), 42]) {
      expect((await add("category", bad)).status).toBe(400);
    }
    expect((await add("category", "All")).status).toBe(400);
  });

  it("slugs are lowercase-dashed and accent-free", () => {
    expect(slugifyOption("Summer Picks!")).toBe("summer-picks");
    expect(slugifyOption("Éternelle  Rose")).toBe("eternelle-rose");
  });
});

describe("categories", () => {
  it("add, rename, use, refuse delete while used, then delete", async () => {
    const res = await add("category", `${PREFIX}Gourmand ${stamp}`);
    expect(res.status).toBe(201);
    const cat = await optionOf(res);
    const row = await prisma.category.findUniqueOrThrow({ where: { id: cat.value } });
    expect(row.slug).toBe(slugifyOption(`${PREFIX}Gourmand ${stamp}`));
    expect((await getCategories()).some((c) => c.id === cat.value)).toBe(true);

    // Same name, or a name with the same slug, is a duplicate.
    expect((await add("category", `${PREFIX}Gourmand ${stamp}`)).status).toBe(409);
    expect((await add("category", `${PREFIX}gourmand ${stamp}!`)).status).toBe(409);

    // Rename keeps the slug (URLs stay valid).
    expect((await rename("category", cat.value, `${PREFIX}Sweet ${stamp}`)).status).toBe(200);
    expect(await prisma.category.findUniqueOrThrow({ where: { id: cat.value } })).toMatchObject({
      name: `${PREFIX}Sweet ${stamp}`,
      slug: row.slug,
    });
    // Renaming to an existing name is refused.
    expect((await rename("category", cat.value, "Floral")).status).toBe(409);

    const product = await createProduct(
      new Request("http://localhost/api/admin/products", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "Option Test",
          slug: `${PREFIX}product-${stamp}`,
          brand: "Test",
          description: "Uses a brand-new category.",
          notes: ["Vanilla"],
          sizeMl: 30,
          priceCents: 5000,
          costCents: 1000,
          stock: 3,
          gender: "unisex",
          categoryId: cat.value,
          images: [{ url: "https://picsum.photos/seed/opt/800/1000" }],
        }),
      }),
    );
    expect(product.status).toBe(201);

    const blocked = await remove("category", cat.value);
    expect(blocked.status).toBe(409);
    expect(((await blocked.json()) as { error: string }).error).toMatch(/used by 1 perfume/);

    await prisma.product.delete({ where: { slug: `${PREFIX}product-${stamp}` } });
    expect((await remove("category", cat.value)).status).toBe(200);
    expect((await remove("category", cat.value)).status).toBe(404);
  });
});

describe("genders", () => {
  it("a new gender can be used on a perfume and shows its name in the store", async () => {
    const res = await add("gender", `${PREFIX}Kids ${stamp}`);
    expect(res.status).toBe(201);
    const gender = await optionOf(res);
    const categoryId = (await prisma.category.findFirstOrThrow()).id;
    const body = (g: string) => ({
      name: "Gender Test",
      slug: `${PREFIX}gender-${stamp}`,
      brand: "Test",
      description: "Uses a brand-new gender.",
      notes: ["Pear"],
      sizeMl: 30,
      priceCents: 5000,
      costCents: 1000,
      stock: 3,
      gender: g,
      categoryId,
      images: [{ url: "https://picsum.photos/seed/gen/800/1000" }],
    });
    const post = (g: string) =>
      createProduct(
        new Request("http://localhost/api/admin/products", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body(g)),
        }),
      );

    const unknown = await post("no-such-gender");
    expect(unknown.status).toBe(400);
    expect(((await unknown.json()) as { error: string }).error).toMatch(/gender does not exist/);

    expect((await post(gender.value)).status).toBe(201);
    const view = await getProductBySlug(`${PREFIX}gender-${stamp}`);
    expect(view).toMatchObject({ gender: gender.value, genderName: `${PREFIX}Kids ${stamp}` });
    expect((await remove("gender", gender.value)).status).toBe(409);
  });

  it("the three seeded genders exist with their usage counts", async () => {
    const genders = await listOptions("gender");
    expect(genders.map((g) => g.value)).toEqual(expect.arrayContaining(["women", "men", "unisex"]));
    const total = genders.reduce((n, g) => n + g.usage, 0);
    expect(total).toBe(await prisma.product.count());
  });
});

describe("carousel tags", () => {
  it("a new tag gets an UPPER_SNAKE key, can be used, and renames show in the carousel", async () => {
    const res = await add("tag", `Vitest Opt ${stamp}`);
    expect(res.status).toBe(201);
    const tag = await optionOf(res);
    expect(tag.value).toBe(`VITEST_OPT_${stamp.toUpperCase()}`);

    const candidate = await prisma.product.findFirstOrThrow({
      where: { featured: null },
      select: { id: true, slug: true },
    });
    const colors = { colorFrom: "#111111", colorTo: "#222222", glow: "#333333" };
    const post = (t: string) =>
      addFeatured(
        new Request("http://localhost/api/admin/featured", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ productId: candidate.id, tag: t, ...colors }),
        }),
      );
    expect((await post("NO_SUCH_TAG")).status).toBe(400);
    expect((await post(tag.value)).status).toBe(201);

    const label = async () =>
      (await getFeatured()).find((f) => f.product.slug === candidate.slug)?.tag;
    expect(await label()).toBe(`Vitest Opt ${stamp}`);
    await rename("tag", tag.value, `Vitest Opt Hot ${stamp}`);
    expect(await label()).toBe(`Vitest Opt Hot ${stamp}`);

    expect((await remove("tag", tag.value)).status).toBe(409);
    await prisma.featuredProduct.deleteMany({ where: { productId: candidate.id } });
    expect((await remove("tag", tag.value)).status).toBe(200);
  });
});
