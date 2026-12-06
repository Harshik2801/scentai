import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin/guard";
import { reindexChatbot } from "@/lib/chatbot";
import { consume, LIMITS, tooManyRequests } from "@/lib/rate-limit";

/**
 * POST /api/admin/chatbot/reindex: rebuild the chatbot's search index from the current
 * products, FAQs and policies. Run it after changing the catalog.
 * 401/403 not an admin, 429 rate limit, 502 AI failed, 503 AI service down.
 */
export async function POST() {
  const gate = await requireAdmin();
  if (!gate.ok) return gate.response;
  const limit = consume(`chatbot-reindex:user:${gate.userId}`, LIMITS.chatbotReindexPerUser);
  if (!limit.ok) return tooManyRequests(limit.retryAfterSec);

  const result = await reindexChatbot();
  if (!result.ok) {
    return NextResponse.json(
      { error: result.error },
      { status: result.status === 0 ? 503 : 502 },
    );
  }
  return NextResponse.json(result.data);
}
