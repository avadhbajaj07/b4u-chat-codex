import { NextResponse } from "next/server";
import { requireRole, toErrorResponse } from "@/lib/auth/account";
import { supabaseAdmin } from "@/lib/ai/admin-client";
import { loadAiConfig } from "@/lib/ai/config";
import { generateReply } from "@/lib/ai/generate";
import { AiError } from "@/lib/ai/types";
import { logAiUsage } from "@/lib/ai/usage";
import { checkRateLimit, rateLimitResponse, RATE_LIMITS } from "@/lib/rate-limit";

const TEMPLATE_CATEGORIES = ["Marketing", "Utility"];

export async function POST(request: Request) {
  try {
    const { supabase, accountId, userId } = await requireRole("admin");
    const userLimit = checkRateLimit(`ai-draft:${userId}`, RATE_LIMITS.aiDraft);
    if (!userLimit.success) return rateLimitResponse(userLimit);
    const accountLimit = checkRateLimit(`ai-draft-acct:${accountId}`, RATE_LIMITS.aiDraftAccount);
    if (!accountLimit.success) return rateLimitResponse(accountLimit);

    const body = await request.json().catch(() => null);
    const brief = typeof body?.brief === "string" ? body.brief.trim() : "";
    const category = body?.category;
    const language = body?.language;
    if (!brief || brief.length > 1000 || !TEMPLATE_CATEGORIES.includes(category) ||
        typeof language !== "string" || !/^[a-z]{2,3}(?:_[A-Z]{2})?$/.test(language)) {
      return NextResponse.json({ error: "Provide a brief, a Marketing or Utility category, and a template language." }, { status: 400 });
    }

    const config = await loadAiConfig(supabase, accountId);
    if (!config) {
      return NextResponse.json({ error: "Enable a b4u.chat AI provider in AI Agents setup to generate a draft." }, { status: 400 });
    }

    const { text, usage } = await generateReply({
      config,
      systemPrompt: "Write one concise WhatsApp message template body for human review. Return plain message text only. Use the requested language. Use sequential {{1}}, {{2}} placeholders for customer-specific values and keep the body within 1024 characters. Keep Utility drafts transactional. Do not invent prices, promo terms, offers, booking details or links.",
      messages: [{ role: "user", content: JSON.stringify({ brief, category, language }) }],
    });

    try {
      void logAiUsage(supabaseAdmin(), { accountId, conversationId: null, mode: "draft", provider: config.provider, model: config.model, usage });
    } catch (error) {
      console.error("[ai/template-draft] Could not start usage logging", error);
    }
    if (!text || text.length > 1024) {
      return NextResponse.json({ error: "The provider returned an invalid template body. Try a shorter brief." }, { status: 502 });
    }

    return NextResponse.json({ draft: text });
  } catch (error) {
    if (error instanceof AiError) {
      const status = error.status >= 500 ? 502 : 400;
      return NextResponse.json({ error: "The configured AI provider could not generate a draft." }, { status });
    }
    return toErrorResponse(error);
  }
}
