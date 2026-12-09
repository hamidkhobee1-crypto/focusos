/**
 * AI radar engine (decision #37) — the professional core of the «رادار
 * فرصت‌های درآمدی». The old radar was a manual notes list whose only automatic
 * capability (web search) stayed dormant without optional search secrets.
 * This module turns the user's OWN recorded idea into 3–6 revenue-opportunity
 * hypotheses through the existing honest AI chain.
 *
 * Honesty rules (same DNA as insight/suggest-scores):
 * - The model only sees the user's real recorded idea fields.
 * - Output is ADVISORY: proposals are labeled speculative, never carry a URL
 *   or a source (the model must not invent evidence), and every proposal must
 *   state which evidence the user should seek next.
 * - Nothing is persisted here — the route answers with proposals only; the
 *   user reviews and explicitly saves (sourceType AI, credibility UNKNOWN).
 * - Every failure mode degrades honestly (503/502 with clean Persian copy).
 *
 * This module is pure: schema + prompt builders + output hygiene. The route
 * (/api/opportunities/radar) gathers the idea, runs the model chain and
 * maps failures; the UI renders proposal cards with an explicit «پیش‌ثبت».
 */

import { z } from "zod";
import { hardenSystemPrompt, sanitizeUntrustedText } from "@/lib/ai/guard";
import { stripForeignScript, type LlmMessage } from "@/lib/ai/helpers";

/** Revenue horizon of a hypothesis — shown as a badge, stored in notes on save. */
export const RADAR_HORIZONS = ["QUICK_WIN", "MID_TERM", "LONG_TERM"] as const;
export type RadarHorizon = (typeof RADAR_HORIZONS)[number];

export const RADAR_HORIZON_LABELS: Record<RadarHorizon, string> = {
  QUICK_WIN: "برد سریع",
  MID_TERM: "میان‌مدت",
  LONG_TERM: "بلندمدت",
};

export const aiRadarProposalSchema = z.object({
  title: z.string().min(5, "عنوان فرصت حداقل ۵ نویسه است").max(160),
  description: z.string().min(10).max(1000),
  revenueModel: z.string().min(5).max(300),
  horizon: z.enum(RADAR_HORIZONS),
  pros: z.array(z.string().min(2).max(200)).max(5).default([]),
  cons: z.array(z.string().min(2).max(200)).max(5).default([]),
  suggestedAction: z.string().min(5).max(300),
  evidenceNeed: z.string().min(5).max(300),
});

export const aiRadarSchema = z.object({
  summary: z.string().min(20).max(1200),
  proposals: z.array(aiRadarProposalSchema).min(3).max(6),
});

export type AiRadarProposal = z.infer<typeof aiRadarProposalSchema>;
export type AiRadar = z.infer<typeof aiRadarSchema>;

/** The idea fields the radar is allowed to see — all user-owned, sanitized. */
export interface RadarIdeaInput {
  title: string;
  description: string;
  problem: string;
  targetCustomer: string;
  revenueModel: string;
  category: string;
  tags: string;
}

const RADAR_SYSTEM = `تو تحلیلگر فرصت‌های درآمدی FocusOS هستی. بر پایهٔ ایدهٔ ثبت‌شدهٔ کاربر، ۳ تا ۶ فرضیهٔ درآمدی مشخص و واقع‌بینانه پیشنهاد می‌دهی.

قواعد:
- خروجی فقط JSON معتبر، بدون \`\`\` و بدون متن اضافه، دقیقاً این ساختار:
{"summary":"...","proposals":[{"title":"...","description":"...","revenueModel":"...","horizon":"QUICK_WIN","pros":["..."],"cons":["..."],"suggestedAction":"...","evidenceNeed":"..."}]}
- summary: دو تا چهار جمله فارسی که صادقانه می‌گوید دادهٔ ایده چه چیزی را پشتیبانی می‌کند و کجا گمان است؛ اگر دادهٔ ایده کم است، صریح بگو و حدس را حدس بنام.
- هر proposal یک راه درآمدی متفاوت از ایده است (نه تکرار خودِ ایده): عنوان کوتاه، توضیح مشخص، مدل درآمدی (چگونه پول وارد می‌شود)، افق (QUICK_WIN برای درآمد در چند هفته، MID_TERM در چند ماه، LONG_TERM بیشتر)، امتیازها و محدودیت‌های صادقانه، اقدام پیشنهادی کوچک و همین‌هفته‌قابل‌انجام، و شواهد لازم (کاربر باید دقیقاً چه چیزی را بررسی/آزمایش کند).
- هیچ URL، آمار، نام بازار یا منبعی از خودت نساز؛ اگر عدد یا دادهٔ بیرونی لازم است، فقط بنویس چه شواهدی باید پیدا شود.
- فرضیه‌های تو مشورتی هستند و هرگز مدرک بازار یا شواهد اعتبارسنجی محسوب نمی‌شوند؛ سطح اعتماد همه «نامشخص» است تا خود کاربر بسنجد.
- فقط فارسی بنویس.`;

/** Build the two-message prompt for one idea (system + user/data). */
export function buildAiRadarMessages(idea: RadarIdeaInput): LlmMessage[] {
  const clean = (value: string, maxLen: number): string =>
    value.trim() ? sanitizeUntrustedText(value, maxLen).text : "";
  const tags = (() => {
    try {
      const parsed: unknown = JSON.parse(idea.tags);
      return Array.isArray(parsed)
        ? parsed.filter((t): t is string => typeof t === "string").slice(0, 8)
        : [];
    } catch {
      return [];
    }
  })();
  const dataBlock = [
    idea.title.trim() ? `عنوان ایده: ${clean(idea.title, 200)}` : "",
    idea.category ? `دسته: ${clean(idea.category, 100)}` : "",
    tags.length ? `برچسب‌ها: ${tags.map((t) => clean(t, 40)).filter(Boolean).join("، ")}` : "",
    idea.description ? `توصیف: ${clean(idea.description, 800)}` : "",
    idea.problem ? `مسئله: ${clean(idea.problem, 800)}` : "",
    idea.targetCustomer ? `مشتری هدف: ${clean(idea.targetCustomer, 500)}` : "",
    idea.revenueModel ? `مدل درآمدی ثبت‌شده: ${clean(idea.revenueModel, 500)}` : "",
  ]
    .filter(Boolean)
    .join("\n");
  return [
    { role: "system", content: hardenSystemPrompt(RADAR_SYSTEM) },
    {
      role: "user",
      content: `ایدهٔ ثبت‌شدهٔ کاربر:\n${dataBlock || "(فیلدها خالی هستند)"}\nفرضیه‌های درآمدی را در JSON بده.`,
    },
  ];
}

/**
 * Decision #31 hygiene, carried to the radar: the served model may leak a
 * stray foreign glyph into Persian prose — CJK/kana/hangul glyphs are
 * stripped from every rendered string AFTER validation (so the schema
 * min-lengths still gate the raw model output).
 */
export function sanitizeAiRadarOutput(radar: AiRadar): AiRadar {
  return {
    summary: stripForeignScript(radar.summary),
    proposals: radar.proposals.map((p) => ({
      title: stripForeignScript(p.title),
      description: stripForeignScript(p.description),
      revenueModel: stripForeignScript(p.revenueModel),
      horizon: p.horizon,
      pros: p.pros.map((x) => stripForeignScript(x)),
      cons: p.cons.map((x) => stripForeignScript(x)),
      suggestedAction: stripForeignScript(p.suggestedAction),
      evidenceNeed: stripForeignScript(p.evidenceNeed),
    })),
  };
}

/** Pros/cons arrays may be missing on legacy/degraded output — normalize once. */
export function normalizeAiRadar(raw: AiRadar): AiRadar {
  return {
    summary: raw.summary.trim(),
    proposals: raw.proposals.map((p) => ({
      ...p,
      title: p.title.trim(),
      description: p.description.trim(),
      revenueModel: p.revenueModel.trim(),
      suggestedAction: p.suggestedAction.trim(),
      evidenceNeed: p.evidenceNeed.trim(),
      pros: Array.isArray(p.pros) ? p.pros.filter((x) => x.trim()) : [],
      cons: Array.isArray(p.cons) ? p.cons.filter((x) => x.trim()) : [],
    })),
  };
}
