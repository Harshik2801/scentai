import { prisma } from "@/lib/prisma";
import { getStorage } from "@/lib/storage";
import { isUploadUrl, UPLOAD_URL_PREFIX } from "@/lib/upload-url";

/**
 * Photo cleanup. Uploaded files are not tied to the database by a foreign key, so a file can be
 * left behind in two ways: a product is deleted or its image list is replaced (the rows go, the
 * file stays), or an admin uploads a photo and never saves the form. Both are handled here.
 * A file is only ever removed when NO product image still points at it.
 */

const nameOf = (url: string) => url.slice(UPLOAD_URL_PREFIX.length);

/**
 * Delete the uploaded files in `urls` that no product image uses any more. Call it AFTER the
 * database change. Remote (picsum) URLs and anything that is not an upload are ignored.
 * Never throws: a storage hiccup must not undo a product edit; the sweep below catches leftovers.
 */
export async function deleteUnusedUploads(urls: string[]): Promise<number> {
  const candidates = [...new Set(urls.filter(isUploadUrl))];
  if (candidates.length === 0) return 0;
  try {
    const stillUsed = new Set(
      (await prisma.productImage.findMany({ where: { url: { in: candidates } }, select: { url: true } })).map((r) => r.url),
    );
    const storage = await getStorage();
    let deleted = 0;
    for (const url of candidates) {
      if (stillUsed.has(url)) continue;
      await storage.delete(nameOf(url));
      deleted++;
    }
    return deleted;
  } catch (err) {
    console.error("[uploads] cleanup failed:", (err as Error).message);
    return 0;
  }
}

export type SweepResult = { checked: number; used: number; tooNew: number; deleted: string[] };

/**
 * Remove stored photos that no product uses. Files younger than `olderThanMs` are kept: an admin
 * may have just uploaded a photo and still be filling in the form. `dryRun` only reports.
 */
export async function sweepOrphanUploads({
  olderThanMs = 24 * 60 * 60 * 1000,
  dryRun = false,
  now = new Date(),
}: { olderThanMs?: number; dryRun?: boolean; now?: Date } = {}): Promise<SweepResult> {
  const storage = await getStorage();
  const files = await storage.list();
  const used = new Set(
    (await prisma.productImage.findMany({ where: { url: { startsWith: UPLOAD_URL_PREFIX } }, select: { url: true } })).map(
      (r) => nameOf(r.url),
    ),
  );
  const result: SweepResult = { checked: files.length, used: 0, tooNew: 0, deleted: [] };
  for (const file of files) {
    if (used.has(file.name)) {
      result.used++;
    } else if (now.getTime() - file.modifiedAt.getTime() < olderThanMs) {
      result.tooNew++;
    } else {
      if (!dryRun) await storage.delete(file.name);
      result.deleted.push(file.name);
    }
  }
  return result;
}
