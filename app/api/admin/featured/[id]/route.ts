import { NextResponse } from "next/server";
import { adminErrorResponse, badRequest, readJson, requireAdmin } from "@/lib/admin/guard";
import { removeFeatured, updateFeatured } from "@/lib/admin/featured";
import { featuredUpdateSchema } from "@/lib/validation";

type Ctx = { params: Promise<{ id: string }> };

/** PATCH /api/admin/featured/[id]: change the tag and/or colours. */
export async function PATCH(req: Request, { params }: Ctx) {
  const gate = await requireAdmin();
  if (!gate.ok) return gate.response;

  const parsed = featuredUpdateSchema.safeParse(await readJson(req));
  if (!parsed.success) return badRequest(parsed.error.issues);

  const { id } = await params;
  try {
    await updateFeatured(id, parsed.data);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return adminErrorResponse(err, "update featured");
  }
}

/** DELETE /api/admin/featured/[id]: take a perfume out of the carousel. */
export async function DELETE(_req: Request, { params }: Ctx) {
  const gate = await requireAdmin();
  if (!gate.ok) return gate.response;

  const { id } = await params;
  try {
    await removeFeatured(id);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return adminErrorResponse(err, "remove featured");
  }
}
