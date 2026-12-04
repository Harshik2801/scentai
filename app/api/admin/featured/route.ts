import { NextResponse } from "next/server";
import { adminErrorResponse, badRequest, readJson, requireAdmin } from "@/lib/admin/guard";
import { addFeatured, reorderFeatured } from "@/lib/admin/featured";
import { featuredCreateSchema, featuredReorderSchema } from "@/lib/validation";

/** POST /api/admin/featured: add a perfume to the end of the hero carousel (409 if already in). */
export async function POST(req: Request) {
  const gate = await requireAdmin();
  if (!gate.ok) return gate.response;

  const parsed = featuredCreateSchema.safeParse(await readJson(req));
  if (!parsed.success) return badRequest(parsed.error.issues);

  try {
    const featured = await addFeatured(parsed.data);
    return NextResponse.json({ featured }, { status: 201 });
  } catch (err) {
    return adminErrorResponse(err, "add featured");
  }
}

/** PUT /api/admin/featured { ids }: save the full carousel order (409 if the list is stale). */
export async function PUT(req: Request) {
  const gate = await requireAdmin();
  if (!gate.ok) return gate.response;

  const parsed = featuredReorderSchema.safeParse(await readJson(req));
  if (!parsed.success) return badRequest(parsed.error.issues);

  try {
    await reorderFeatured(parsed.data.ids);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return adminErrorResponse(err, "reorder featured");
  }
}
