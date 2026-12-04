import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { AdminError } from "@/lib/admin/errors";
import type { OptionList } from "@/lib/validation";

/**
 * Admin-editable dropdown lists: perfume categories, genders and carousel tags.
 *
 * - Adding: the admin types a name; the key (slug) is generated from it and never changes,
 *   because it is stored on products and used in URLs (/category/<slug>).
 * - Renaming changes only the display name.
 * - Deleting is refused while the option is in use, so no perfume or carousel row is left
 *   pointing at nothing (the foreign keys would refuse it as well).
 */

export type OptionView = { value: string; label: string; usage: number };

const LIST_LABEL: Record<OptionList, { one: string; usedBy: string }> = {
  category: { one: "category", usedBy: "perfume(s)" },
  gender: { one: "gender", usedBy: "perfume(s)" },
  tag: { one: "tag", usedBy: "featured perfume(s)" },
};

/** Slugs that would clash with fixed routes or meanings. "all" is the Browse-all page. */
const RESERVED = new Set(["all", "new"]);

/** "Summer Picks!" -> "summer-picks" */
export function slugifyOption(name: string) {
  return name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 50);
}

export async function listOptions(list: OptionList): Promise<OptionView[]> {
  if (list === "category") {
    const rows = await prisma.category.findMany({
      orderBy: { name: "asc" },
      include: { _count: { select: { products: true } } },
    });
    return rows.map((r) => ({ value: r.id, label: r.name, usage: r._count.products }));
  }
  if (list === "gender") {
    const rows = await prisma.gender.findMany({
      orderBy: { name: "asc" },
      include: { _count: { select: { products: true } } },
    });
    return rows.map((r) => ({ value: r.slug, label: r.name, usage: r._count.products }));
  }
  const rows = await prisma.featuredTag.findMany({
    orderBy: { name: "asc" },
    include: { _count: { select: { featured: true } } },
  });
  return rows.map((r) => ({ value: r.slug, label: r.name, usage: r._count.featured }));
}

function duplicate(list: OptionList): never {
  throw new AdminError(`A ${LIST_LABEL[list].one} with that name already exists.`, 409);
}

export async function createOption(list: OptionList, name: string): Promise<OptionView> {
  const slug = slugifyOption(name);
  if (!slug) throw new AdminError("Use at least one letter or number.", 400);
  if (RESERVED.has(slug)) throw new AdminError(`"${name}" is a reserved name.`, 400);
  try {
    if (list === "category") {
      const r = await prisma.category.create({ data: { name, slug } });
      return { value: r.id, label: r.name, usage: 0 };
    }
    if (list === "gender") {
      const r = await prisma.gender.create({ data: { name, slug } });
      return { value: r.slug, label: r.name, usage: 0 };
    }
    // Existing tags use UPPER_SNAKE keys (NEW_LAUNCH); new ones follow the same style.
    const r = await prisma.featuredTag.create({
      data: { name, slug: slug.toUpperCase().replace(/-/g, "_") },
    });
    return { value: r.slug, label: r.name, usage: 0 };
  } catch (err) {
    // Same name, or a different name that gives the same slug ("Summer!" vs "summer").
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      duplicate(list);
    }
    throw err;
  }
}

export async function renameOption(list: OptionList, key: string, name: string) {
  try {
    if (list === "category") await prisma.category.update({ where: { id: key }, data: { name } });
    else if (list === "gender") await prisma.gender.update({ where: { slug: key }, data: { name } });
    else await prisma.featuredTag.update({ where: { slug: key }, data: { name } });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError) {
      if (err.code === "P2002") duplicate(list);
      if (err.code === "P2025") throw new AdminError("That option no longer exists.", 404);
    }
    throw err;
  }
}

export async function deleteOption(list: OptionList, key: string) {
  const usage =
    list === "category"
      ? await prisma.product.count({ where: { categoryId: key } })
      : list === "gender"
        ? await prisma.product.count({ where: { gender: key } })
        : await prisma.featuredProduct.count({ where: { tag: key } });
  if (usage > 0) {
    throw new AdminError(
      `This ${LIST_LABEL[list].one} is used by ${usage} ${LIST_LABEL[list].usedBy}. Change those first.`,
      409,
    );
  }
  try {
    const deleted =
      list === "category"
        ? await prisma.category.deleteMany({ where: { id: key } })
        : list === "gender"
          ? await prisma.gender.deleteMany({ where: { slug: key } })
          : await prisma.featuredTag.deleteMany({ where: { slug: key } });
    if (deleted.count === 0) throw new AdminError("That option no longer exists.", 404);
  } catch (err) {
    // Something started using it between the count and the delete.
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2003") {
      throw new AdminError(`This ${LIST_LABEL[list].one} is now in use and cannot be deleted.`, 409);
    }
    throw err;
  }
}
