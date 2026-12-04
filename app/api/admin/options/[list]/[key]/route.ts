import { NextResponse } from "next/server";
import { adminErrorResponse, badRequest, readJson, requireAdmin } from "@/lib/admin/guard";
import { deleteOption, renameOption } from "@/lib/admin/options";
import { OPTION_LISTS, optionNameSchema, type OptionList } from "@/lib/validation";

type Ctx = { params: Promise<{ list: string; key: string }> };

async function target(params: Ctx["params"]) {
  const { list, key } = await params;
  return OPTION_LISTS.includes(list as OptionList)
    ? { list: list as OptionList, key: decodeURIComponent(key) }
    : null;
}

const unknownList = () => NextResponse.json({ error: "Unknown list." }, { status: 404 });

/** PATCH /api/admin/options/[list]/[key] { name }: rename (the key never changes). */
export async function PATCH(req: Request, { params }: Ctx) {
  const gate = await requireAdmin();
  if (!gate.ok) return gate.response;
  const t = await target(params);
  if (!t) return unknownList();

  const parsed = optionNameSchema.safeParse(await readJson(req));
  if (!parsed.success) return badRequest(parsed.error.issues);

  try {
    await renameOption(t.list, t.key, parsed.data.name);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return adminErrorResponse(err, `rename ${t.list}`);
  }
}

/** DELETE /api/admin/options/[list]/[key]: only when nothing uses it (409 otherwise). */
export async function DELETE(_req: Request, { params }: Ctx) {
  const gate = await requireAdmin();
  if (!gate.ok) return gate.response;
  const t = await target(params);
  if (!t) return unknownList();

  try {
    await deleteOption(t.list, t.key);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return adminErrorResponse(err, `delete ${t.list}`);
  }
}
