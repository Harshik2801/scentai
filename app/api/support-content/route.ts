import { NextResponse } from "next/server";
import { faqs, policies } from "@/lib/data/support-content";

/**
 * GET /api/support-content: the shop's FAQs and policies as JSON. Public, read-only. The AI
 * service calls it when it builds the chatbot's search index.
 */
export async function GET() {
  return NextResponse.json({ faqs, policies });
}
