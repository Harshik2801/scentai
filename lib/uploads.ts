import { randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { UPLOAD_NAME_RE, UPLOAD_URL_PREFIX } from "@/lib/upload-url";

/**
 * Product photos uploaded by admins, stored as files on local disk.
 *
 * Files live in UPLOAD_DIR (default: ./uploads, gitignored), NOT in public/: Next.js only
 * serves public/ files that existed when the server started, so new uploads would 404 in
 * production. They are served by GET /api/uploads/[name] instead.
 *
 * Local disk fits one server (development, a VPS). Serverless hosts have no persistent
 * disk, so production there needs object storage (S3, Cloudinary, Vercel Blob).
 */
export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

export type ImageKind = { ext: "jpg" | "png" | "webp"; mime: "image/jpeg" | "image/png" | "image/webp" };

/** Decide the real image type from the first bytes; the client-sent type is not trusted. */
export function sniffImage(bytes: Uint8Array): ImageKind | null {
  const startsWith = (sig: number[], offset = 0) => sig.every((b, i) => bytes[offset + i] === b);
  if (startsWith([0xff, 0xd8, 0xff])) return { ext: "jpg", mime: "image/jpeg" };
  if (startsWith([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return { ext: "png", mime: "image/png" };
  // WebP: "RIFF" + 4 size bytes + "WEBP"
  if (startsWith([0x52, 0x49, 0x46, 0x46]) && startsWith([0x57, 0x45, 0x42, 0x50], 8)) {
    return { ext: "webp", mime: "image/webp" };
  }
  return null;
}

const MIME_BY_EXT: Record<string, ImageKind["mime"]> = {
  jpg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
};

function uploadDir() {
  return path.resolve(process.env.UPLOAD_DIR || path.join(/* turbopackIgnore: true */ process.cwd(), "uploads"));
}

/** Save the bytes under a new random name and return the public URL path. */
export async function saveUpload(bytes: Uint8Array, kind: ImageKind): Promise<string> {
  const name = `${randomUUID()}.${kind.ext}`;
  // turbopackIgnore: the path is only known at run time; tell the bundler not to trace it.
  await mkdir(uploadDir(), { recursive: true });
  await writeFile(path.join(/* turbopackIgnore: true */ uploadDir(), name), bytes);
  return UPLOAD_URL_PREFIX + name;
}

/** Read a stored file, or null when the name is invalid or the file does not exist. */
export async function readUpload(name: string): Promise<{ data: Buffer; mime: string } | null> {
  if (!UPLOAD_NAME_RE.test(name)) return null;
  try {
    const data = await readFile(path.join(/* turbopackIgnore: true */ uploadDir(), name));
    return { data, mime: MIME_BY_EXT[name.split(".").pop()!] };
  } catch {
    return null;
  }
}
