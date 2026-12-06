import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import type { ProductInput, ProductUpdate } from "@/lib/validation";
import { AdminError } from "@/lib/admin/errors";
import { deleteUnusedUploads } from "@/lib/upload-cleanup";

/** Admin product management (Task 4). */


/** Translate known Prisma errors into AdminError; rethrow anything else. */
function translate(err: unknown): never {
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === "P2002") throw new AdminError("Another perfume already uses that slug.", 409);
    if (err.code === "P2003") throw new AdminError("A selected option no longer exists.", 400);
    if (err.code === "P2025") throw new AdminError("Perfume not found.", 404);
  }
  throw err;
}

export function listProductsForAdmin(q?: string) {
  return prisma.product.findMany({
    where: q
      ? {
          OR: [
            { name: { contains: q, mode: "insensitive" } },
            { brand: { contains: q, mode: "insensitive" } },
            { slug: { contains: q, mode: "insensitive" } },
          ],
        }
      : undefined,
    orderBy: [{ name: "asc" }],
    include: {
      category: { select: { name: true } },
      _count: { select: { orderItems: true, reviews: true } },
    },
  });
}

export function getProductForAdmin(id: string) {
  return prisma.product.findUnique({
    where: { id },
    include: { images: true, _count: { select: { orderItems: true } } },
  });
}

/** Clear messages for dropdown values that were deleted meanwhile (the FKs would also refuse). */
async function assertOptionsExist(input: { categoryId?: string; gender?: string }) {
  const [category, gender] = await Promise.all([
    input.categoryId
      ? prisma.category.findUnique({ where: { id: input.categoryId }, select: { id: true } })
      : true,
    input.gender
      ? prisma.gender.findUnique({ where: { slug: input.gender }, select: { slug: true } })
      : true,
  ]);
  if (!category) throw new AdminError("That category does not exist.", 400);
  if (!gender) throw new AdminError("That gender does not exist.", 400);
}

export async function createProduct(input: ProductInput) {
  const { images, ...fields } = input;
  await assertOptionsExist(fields);
  try {
    return await prisma.product.create({
      data: {
        ...fields,
        images: { create: images.map((i) => ({ url: i.url, altText: i.altText || null })) },
      },
      select: { id: true, slug: true },
    });
  } catch (err) {
    translate(err);
  }
}

/** Partial update. When `images` is sent, the image list is replaced as a whole. */
export async function updateProduct(id: string, input: ProductUpdate) {
  const { images, ...fields } = input;
  await assertOptionsExist(fields);
  try {
    // Photos the product had before, so the ones that are dropped can be removed afterwards.
    const before = images
      ? (await prisma.productImage.findMany({ where: { productId: id }, select: { url: true } })).map((i) => i.url)
      : [];
    const updated = await prisma.$transaction(async (tx) => {
      const product = await tx.product.update({
        where: { id },
        data: fields,
        select: { id: true, slug: true, stock: true },
      });
      if (images) {
        await tx.productImage.deleteMany({ where: { productId: id } });
        await tx.productImage.createMany({
          data: images.map((i) => ({ productId: id, url: i.url, altText: i.altText || null })),
        });
      }
      return product;
    });
    // After the change is saved: remove uploaded files that no product image uses any more.
    if (images) await deleteUnusedUploads(before);
    return updated;
  } catch (err) {
    translate(err);
  }
}

/**
 * Delete a perfume that was never ordered (its images, reviews and featured row cascade).
 * Ordered perfumes are kept so order history stays complete; set their stock to 0 instead.
 */
export async function deleteProduct(id: string) {
  const product = await prisma.product.findUnique({
    where: { id },
    select: { _count: { select: { orderItems: true } } },
  });
  if (!product) throw new AdminError("Perfume not found.", 404);
  if (product._count.orderItems > 0) {
    throw new AdminError(
      "This perfume appears in orders and cannot be deleted. Set its stock to 0 to stop selling it.",
      409,
    );
  }
  try {
    const photos = (await prisma.productImage.findMany({ where: { productId: id }, select: { url: true } })).map((i) => i.url);
    await prisma.product.delete({ where: { id } });
    await deleteUnusedUploads(photos); // the image rows are gone, so their files are unused now
  } catch (err) {
    // An order placed between the check and the delete hits the foreign key (P2003).
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2003") {
      throw new AdminError("This perfume was just ordered and cannot be deleted.", 409);
    }
    translate(err);
  }
}
