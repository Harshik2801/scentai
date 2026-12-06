import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { askChatbot, chatRequestSchema } from "@/lib/chatbot";
import { clientIp, consume, LIMITS, tooManyRequests } from "@/lib/rate-limit";

/**
 * POST /api/chatbot { message, history? }: answer a customer question with sources, and
 * sometimes a proposed action (add to cart, order, cancel) that the customer confirms with a
 * button. Visitors can ask general questions; order details need a signed-in customer and are
 * limited to that customer's own orders (the user id comes from the session, not the body).
 * 400 bad input, 429 too many questions, 502/503 the AI service failed or is down.
 */
export async function POST(req: Request) {
  const limit = consume(`chatbot:ip:${clientIp(req.headers)}`, LIMITS.chatbotPerIp);
  if (!limit.ok) return tooManyRequests(limit.retryAfterSec);

  const json = await req.json().catch(() => null);
  const parsed = chatRequestSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid input." },
      { status: 400 },
    );
  }

  const session = await auth();
  const user = session?.user?.id ? { id: session.user.id, name: session.user.name } : null;
  const result = await askChatbot(parsed.data, user);
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
  return NextResponse.json(result.reply);
}
