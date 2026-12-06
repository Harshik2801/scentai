import { z } from "zod";
import { aiFetch } from "@/lib/ai-client";
import {
  loadAccount,
  resolveActions,
  SIGNED_OUT,
  type ChatAction,
} from "@/lib/chatbot-account";

/**
 * Customer support chatbot (Task 9): the browser talks to /api/chatbot, which forwards the
 * question to the Python AI service (retrieval-augmented generation over the shop's own
 * products, FAQs and policies, plus the signed-in customer's own orders).
 *
 * The browser never sends account data: who the customer is comes from the session only.
 */

/** How many earlier messages are forwarded; the service uses only the last five anyway. */
export const MAX_HISTORY_SENT = 10;

export const chatRequestSchema = z.object({
  message: z
    .string()
    .trim()
    .min(1, "Type a question first.")
    .max(500, "Please keep your question under 500 characters."),
  history: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().min(1).max(2000),
      }),
    )
    .max(50)
    .default([]),
});

export const chatSourceSchema = z.object({
  id: z.string(),
  type: z.enum(["product", "faq", "policy", "order"]),
  title: z.string(),
  url: z.string(),
});
export type ChatSource = z.infer<typeof chatSourceSchema>;

const aiChatResponseSchema = z.object({
  answer: z.string(),
  sources: z.array(chatSourceSchema),
  actions: z
    .array(
      z.object({
        type: z.enum(["add_to_cart", "order", "cancel_order"]),
        productSlug: z.string().default(""),
        orderId: z.string().default(""),
        quantity: z.number().int().default(1),
      }),
    )
    .default([]),
});

export type { ChatAction };
export type ChatReply = { answer: string; sources: ChatSource[]; actions: ChatAction[] };

export type ChatResult =
  | { ok: true; reply: ChatReply }
  | { ok: false; status: number; error: string };

const UNAVAILABLE = "The assistant is unavailable right now. Please try again in a moment.";

/** `user` is the signed-in customer from the session, or null for a visitor. */
export async function askChatbot(
  input: z.infer<typeof chatRequestSchema>,
  user: { id: string; name?: string | null } | null = null,
): Promise<ChatResult> {
  const account = user ? await loadAccount(user.id) : SIGNED_OUT;
  const result = await aiFetch<unknown>("/ai/chatbot", {
    method: "POST",
    body: { message: input.message, history: input.history.slice(-MAX_HISTORY_SENT), account },
  });
  if (!result.ok) {
    // Service down: 503. Anything the service itself refused or failed on: 502. Details stay
    // in the log, not in the customer's chat window.
    console.error(`[chatbot] AI service call failed (${result.status}): ${result.error}`);
    return { ok: false, status: result.status === 0 ? 503 : 502, error: UNAVAILABLE };
  }
  const parsed = aiChatResponseSchema.safeParse(result.data);
  if (!parsed.success) {
    console.error("[chatbot] AI service returned an unexpected shape");
    return { ok: false, status: 502, error: UNAVAILABLE };
  }
  const actions = await resolveActions(parsed.data.actions, user, account);
  return { ok: true, reply: { answer: parsed.data.answer, sources: parsed.data.sources, actions } };
}

/** Ask the AI service to rebuild its search index from the current catalog and help content. */
export async function reindexChatbot() {
  return aiFetch<{ indexed: Record<string, number> }>("/ai/chatbot/reindex", {
    method: "POST",
    body: {},
    timeoutMs: 120_000,
  });
}
