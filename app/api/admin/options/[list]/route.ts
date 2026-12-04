import { NextResponse } from "next/server";
import { adminErrorResponse, badRequest, readJson, requireAdmin } from "@/lib/admin/guard";
import { createOption } from "@/lib/admin/options";
import { OPTION_LISTS, optionNameSchema, type OptionList } from "@/lib/validation";

/**
 * POST /api/admin/options/[list] { name }: add an option to an editable dropdown.
 * list = category | gender | tag. 404 unknown list, 400 invalid name, 409 duplicate.
 */
export async function POST(req: Request, { params }: { params: Promise<{ list: string }> }) {
  const gate = await requireAdmin();
  if (!gate.ok) return gate.response;

  const { list } = await params;
  if (!OPTION_LISTS.includes(list as OptionList)) {
    return NextResponse.json({ error: "Unknown list." }, { status: 404 });
  }
  const parsed = optionNameSchema.safeParse(await readJson(req));
  if (!parsed.success) return badRequest(parsed.error.issues);

  try {
    const option = await createOption(list as OptionList, parsed.data.name);
    return NextResponse.json({ option }, { status: 201 });
  } catch (err) {
    return adminErrorResponse(err, `add ${list}`);
  }
}
