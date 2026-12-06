"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { MessageCircle, Send, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ChatActionView } from "@/components/chatbot-actions";
import type { ChatAction, ChatSource } from "@/lib/chatbot";

type Message = {
  id: number;
  role: "user" | "assistant";
  content: string;
  sources?: ChatSource[];
  actions?: ChatAction[];
  /** True for the greeting and for error notices: shown, but not sent back as history. */
  local?: boolean;
};

const GREETING: Message = {
  id: 0,
  role: "assistant",
  local: true,
  content:
    "Hi, I am Scenty. Ask me about our perfumes, shipping, returns or your order. For example: Do you have any woody fragrances under $100?",
};
const TYPE_LABEL: Record<ChatSource["type"], string> = {
  order: "Your order",
  product: "Perfume",
  faq: "FAQ",
  policy: "Policy",
};
const MAX_LENGTH = 500;

/**
 * Floating support chat. The conversation lives only in this component (a page reload starts
 * over), and every answer lists the shop pages it was based on.
 */
export function ChatbotWidget() {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<Message[]>([GREETING]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const nextId = useRef(1);
  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView?.({ block: "end" });
  }, [messages, busy, open]);

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  function add(m: Omit<Message, "id">) {
    setMessages((all) => [...all, { ...m, id: nextId.current++ }]);
  }

  async function send(event: React.FormEvent) {
    event.preventDefault();
    const question = text.trim();
    if (!question || busy) return;
    // History = earlier real turns, without the greeting and error notices.
    const history = messages
      .filter((m) => !m.local)
      .map((m) => ({ role: m.role, content: m.content }));
    add({ role: "user", content: question });
    setText("");
    setBusy(true);
    try {
      const res = await fetch("/api/chatbot", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: question, history }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data && typeof data.answer === "string") {
        add({
          role: "assistant",
          content: data.answer,
          sources: data.sources ?? [],
          actions: data.actions ?? [],
        });
      } else {
        add({
          role: "assistant",
          local: true,
          content: data?.error ?? "Something went wrong. Please try again.",
        });
      }
    } catch {
      add({ role: "assistant", local: true, content: "I could not reach the server. Please try again." });
    } finally {
      setBusy(false);
      inputRef.current?.focus();
    }
  }

  if (!open) {
    return (
      <Button
        type="button"
        size="icon-lg"
        className="fixed right-4 bottom-4 z-40 size-12 rounded-full shadow-lg"
        aria-label="Open chat assistant"
        data-testid="chat-open"
        onClick={() => setOpen(true)}
      >
        <MessageCircle className="size-5" />
      </Button>
    );
  }

  return (
    <section
      role="dialog"
      aria-label="Chat assistant"
      data-testid="chat-panel"
      onKeyDown={(e) => e.key === "Escape" && setOpen(false)}
      className="fixed right-4 bottom-4 z-40 flex h-[32rem] max-h-[calc(100dvh-2rem)] w-[22rem] max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-xl border bg-background shadow-xl"
    >
      <header className="flex items-center justify-between border-b px-4 py-2.5">
        <div>
          <h2 className="text-sm font-semibold">Scenty, ScentAI assistant</h2>
          <p className="text-xs text-muted-foreground">AI answers can be wrong. Check the sources.</p>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label="Close chat"
          onClick={() => setOpen(false)}
        >
          <X className="size-4" />
        </Button>
      </header>

      <div className="flex-1 space-y-3 overflow-y-auto px-4 py-3" aria-live="polite" data-testid="chat-messages">
        {messages.map((m) => (
          <div key={m.id} className={m.role === "user" ? "flex justify-end" : "flex justify-start"}>
            <div
              data-testid={`chat-${m.role}`}
              className={
                m.role === "user"
                  ? "max-w-[85%] rounded-lg bg-primary px-3 py-2 text-sm text-primary-foreground"
                  : "max-w-[92%] rounded-lg bg-muted px-3 py-2 text-sm"
              }
            >
              <p className="whitespace-pre-wrap">{m.content}</p>
              {m.actions?.map((a, i) => (
                <ChatActionView key={i} action={a} />
              ))}
              {m.sources && m.sources.length > 0 && (
                <div className="mt-2 border-t border-border/60 pt-2" data-testid="chat-sources">
                  <p className="text-xs font-medium text-muted-foreground">Sources</p>
                  <ul className="mt-1 space-y-0.5">
                    {m.sources.map((s) => (
                      <li key={s.id} className="text-xs">
                        <Link href={s.url} className="underline underline-offset-2">
                          {s.title}
                        </Link>{" "}
                        <span className="text-muted-foreground">({TYPE_LABEL[s.type]})</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </div>
        ))}
        {busy && (
          <div className="flex justify-start" data-testid="chat-typing" role="status" aria-label="Assistant is typing">
            <div className="flex items-center gap-1 rounded-lg bg-muted px-3 py-3">
              {[0, 150, 300].map((delay) => (
                <span
                  key={delay}
                  className="size-1.5 animate-bounce rounded-full bg-muted-foreground"
                  style={{ animationDelay: `${delay}ms` }}
                />
              ))}
            </div>
          </div>
        )}
        <div ref={endRef} />
      </div>

      <form onSubmit={send} className="flex items-center gap-2 border-t p-3">
        <Input
          ref={inputRef}
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={MAX_LENGTH}
          placeholder="Ask a question..."
          aria-label="Your question"
          disabled={busy}
          autoComplete="off"
        />
        <Button type="submit" size="icon" aria-label="Send" disabled={busy || !text.trim()}>
          <Send className="size-4" />
        </Button>
      </form>
    </section>
  );
}
