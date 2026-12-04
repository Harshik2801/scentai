import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { AdminError } from "@/lib/admin/errors";

/** Home page hero carousel management (Task 4). Rows are shown by ascending `position`. */

export function listFeaturedForAdmin() {
  return prisma.featuredProduct.findMany({
    orderBy: [{ position: "asc" }, { createdAt: "asc" }],
    include: {
      product: { select: { name: true, slug: true, stock: true } },
      tagOption: { select: { name: true } },
    },
  });
}

async function assertTagExists(slug: string) {
  const tag = await prisma.featuredTag.findUnique({ where: { slug }, select: { slug: true } });
  if (!tag) throw new AdminError("That tag does not exist.", 400);
}

/** Add a perfume at the end of the carousel. */
export async function addFeatured(input: {
  productId: string;
  tag: string;
  colorFrom: string;
  colorTo: string;
  glow: string;
}) {
  await assertTagExists(input.tag);
  const last = await prisma.featuredProduct.aggregate({ _max: { position: true } });
  try {
    return await prisma.featuredProduct.create({
      data: { ...input, position: (last._max.position ?? -1) + 1 },
      select: { id: true },
    });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError) {
      if (err.code === "P2002") throw new AdminError("That perfume is already featured.", 409);
      if (err.code === "P2003") throw new AdminError("That perfume does not exist.", 400);
    }
    throw err;
  }
}

export async function updateFeatured(
  id: string,
  data: { tag?: string; colorFrom?: string; colorTo?: string; glow?: string },
) {
  if (data.tag) await assertTagExists(data.tag);
  const updated = await prisma.featuredProduct.updateMany({ where: { id }, data });
  if (updated.count === 0) throw new AdminError("Featured perfume not found.", 404);
}

export async function removeFeatured(id: string) {
  const deleted = await prisma.featuredProduct.deleteMany({ where: { id } });
  if (deleted.count === 0) throw new AdminError("Featured perfume not found.", 404);
}

/**
 * Save a new order. `ids` must list every featured row exactly once; positions become
 * 0, 1, 2, ... in that order (one transaction, so the carousel never shows half a reorder).
 */
export async function reorderFeatured(ids: string[]) {
  const existing = await prisma.featuredProduct.findMany({ select: { id: true } });
  const known = new Set(existing.map((r) => r.id));
  const unique = new Set(ids);
  if (unique.size !== ids.length || ids.length !== known.size || ids.some((i) => !known.has(i))) {
    throw new AdminError("The list changed. Reload the page and try again.", 409);
  }
  await prisma.$transaction(
    ids.map((id, position) => prisma.featuredProduct.update({ where: { id }, data: { position } })),
  );
}
