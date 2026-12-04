import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin/guard";
import { MAX_UPLOAD_BYTES, saveUpload, sniffImage } from "@/lib/uploads";

/**
 * POST /api/admin/uploads: multipart form with one `image` file (JPEG, PNG or WebP, max 5 MB).
 * Returns { url } to put in a product's images list.
 * 401/403 not an admin, 400 missing, too big or not a real image, 429 rate limit.
 */
export async function POST(req: Request) {
  const gate = await requireAdmin();
  if (!gate.ok) return gate.response;

  const form = await req.formData().catch(() => null);
  const file = form?.get("image");
  if (!(file instanceof File) || file.size === 0) {
    return NextResponse.json({ error: "Choose an image file." }, { status: 400 });
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    return NextResponse.json({ error: "The image must be smaller than 5 MB." }, { status: 400 });
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  const kind = sniffImage(bytes);
  if (!kind) {
    return NextResponse.json({ error: "The file must be a JPEG, PNG or WebP image." }, { status: 400 });
  }

  try {
    return NextResponse.json({ url: await saveUpload(bytes, kind) }, { status: 201 });
  } catch (err) {
    console.error("[admin] upload failed:", (err as Error).message);
    return NextResponse.json({ error: "Could not save the image. Please try again." }, { status: 500 });
  }
}
