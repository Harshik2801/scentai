import { NextResponse } from "next/server";
import { aiFetch } from "@/lib/ai-client";
import { badRequest, requireAdmin } from "@/lib/admin/guard";
import { consume, LIMITS, tooManyRequests } from "@/lib/rate-limit";
import { aiDescriptionSpecsSchema } from "@/lib/validation";

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];

export type AiDescription = {
  title: string;
  description: string;
  tags: string[];
  /** Read from the photo; empty when the AI did not recognise the perfume. */
  name: string;
  brand: string;
  notes: string[];
};

/**
 * POST /api/admin/ai/description: multipart form with `image` (file) and `specs` (JSON string).
 * Checks admin access, validates the input, then forwards it to the Python AI service.
 * 401/403 not an admin, 400 bad input, 429 rate limit, 502 AI failed, 503 AI service down.
 */
export async function POST(req: Request) {
  const gate = await requireAdmin();
  if (!gate.ok) return gate.response;

  const limit = consume(`ai-description:user:${gate.userId}`, LIMITS.aiGenerationsPerUser);
  if (!limit.ok) return tooManyRequests(limit.retryAfterSec);

  const form = await req.formData().catch(() => null);
  if (!form) return NextResponse.json({ error: "Send a multipart form." }, { status: 400 });

  const image = form.get("image");
  if (!(image instanceof File) || image.size === 0) {
    return NextResponse.json({ error: "Choose a product photo first." }, { status: 400 });
  }
  if (!IMAGE_TYPES.includes(image.type)) {
    return NextResponse.json({ error: "The photo must be a JPEG, PNG or WebP." }, { status: 400 });
  }
  if (image.size > MAX_IMAGE_BYTES) {
    return NextResponse.json({ error: "The photo must be smaller than 5 MB." }, { status: 400 });
  }

  let rawSpecs: unknown = null;
  try {
    rawSpecs = JSON.parse(String(form.get("specs") ?? ""));
  } catch {
    // falls through to the validation error below
  }
  const specs = aiDescriptionSpecsSchema.safeParse(rawSpecs);
  if (!specs.success) return badRequest(specs.error.issues);

  const upstream = new FormData();
  upstream.append("image", image, image.name || "photo");
  upstream.append("specs", JSON.stringify(specs.data));

  const result = await aiFetch<AiDescription>("/ai/descriptions", {
    method: "POST",
    body: upstream,
    timeoutMs: 60_000,
  });
  if (result.ok) return NextResponse.json(result.data);

  if (result.status === 0) {
    return NextResponse.json(
      { error: "The AI service is not available right now. Please try again later." },
      { status: 503 },
    );
  }
  console.error(`[admin] ai description failed: ${result.status} ${result.error}`);
  return NextResponse.json(
    { error: "The AI could not generate a description. Please try again." },
    { status: 502 },
  );
}
