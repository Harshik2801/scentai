import { readUpload } from "@/lib/uploads";

/**
 * GET /api/uploads/[name]: serves a product photo saved by the admin upload route.
 * Public (product pages are public). Names are random UUIDs, so the file never changes and
 * can be cached for a long time.
 */
export async function GET(_req: Request, ctx: { params: Promise<{ name: string }> }) {
  const { name } = await ctx.params;
  const file = await readUpload(name);
  if (!file) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(file.data), {
    headers: {
      "Content-Type": file.mime,
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
