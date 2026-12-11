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

/**
 * Decision #40 — the honest basis of every proposal. The radar NEVER refuses
 * to analyze because the idea's fields are thin: when the idea data is rich
 * the hypotheses are grounded in it (OWN_DATA); when it is thin, the radar
 * still delivers 5 analyses built on category-level reasoning — but labels
 * them CATEGORY_INFER so the user knows exactly what the analysis rests on.
 */
export const RADAR_BASES = ["OWN_DATA", "CATEGORY_INFER"] as const;
export type RadarBasis = (typeof RADAR_BASES)[number];

export const RADAR_BASIS_LABELS: Record<RadarBasis, string> = {
  OWN_DATA: "بر پایهٔ دادهٔ ایده",
  CATEGORY_INFER: "استنتاج دسته‌بندی",
};

/**
 * Decision #44 — honest geography of each hypothesis: IRAN (داخلی),
 * GLOBAL (فرامرزی) or BOTH (ترکیبی). The user asked for «فقط روش‌های داخل
 * ایران نباشد و خارج ایران هم باشد» — so the prompt mandates at least two
 * cross-border hypotheses and every proposal carries an explicit badge.
 */
export const RADAR_GEOGRAPHIES = ["IRAN", "GLOBAL", "BOTH"] as const;
export type RadarGeography = (typeof RADAR_GEOGRAPHIES)[number];

export const RADAR_GEOGRAPHY_LABELS: Record<RadarGeography, string> = {
  IRAN: "داخل ایران",
  GLOBAL: "بین‌المللی",
  BOTH: "ایران و جهان",
};

export const aiRadarProposalSchema = z.object({
  title: z.string().min(5, "عنوان فرصت حداقل ۵ نویسه است").max(160),
  description: z.string().min(10).max(1000),
  revenueModel: z.string().min(5).max(300),
  horizon: z.enum(RADAR_HORIZONS),
  // Decision #40 — honest basis label per proposal.
  basis: z.enum(RADAR_BASES).default("CATEGORY_INFER"),
  // Decision #44 — honest geography label per proposal.
  geography: z.enum(RADAR_GEOGRAPHIES).default("IRAN"),
  pros: z.array(z.string().min(2).max(200)).max(5).default([]),
  cons: z.array(z.string().min(2).max(200)).max(5).default([]),
  suggestedAction: z.string().min(5).max(300),
  evidenceNeed: z.string().min(5).max(300),
});

/**
 * Wave #52 (audit §5) — the advisory MARKET STRUCTURE the radar returns on
 * top of its 5 revenue hypotheses: market segmentation, pricing options,
 * competitor PATTERNS and sales channels.
 *
 * The honesty line is absolute and identical to the proposals above:
 * - The model NEVER invents a named competitor, a price, a market size or a
 *   URL — it describes TYPES/PATTERNS (e.g. «پلتفرم‌های آموزش آنلاین داخلی»)
 *   and says explicitly WHAT must be verified for real names/numbers.
 * - Every segment/pricing entry carries the same basis label as proposals
 *   (OWN_DATA vs CATEGORY_INFER) so the user knows what it rests on.
 * - Everything is advisory; nothing here is market evidence.
 */
export const aiRadarMarketEntrySchema = z.object({
  title: z.string().min(3).max(140),
  description: z.string().min(10).max(500),
  // The honest basis gate applies to the market structure too.
  basis: z.enum(RADAR_BASES).default("CATEGORY_INFER"),
});

export const aiRadarCompetitorTypeSchema = z.object({
  // A PATTERN of competitor (never a fabricated product/company name).
  pattern: z.string().min(3).max(220),
  whyRelevant: z.string().min(10).max(400),
  // What the user must actually verify to find the REAL names/prices.
  verifyNeed: z.string().min(5).max(300),
});

export const aiRadarMarketSchema = z.object({
  segments: z.array(aiRadarMarketEntrySchema).min(2).max(5),
  pricingOptions: z.array(aiRadarMarketEntrySchema).min(2).max(5),
  competitorTypes: z.array(aiRadarCompetitorTypeSchema).min(1).max(5),
  channels: z.array(aiRadarMarketEntrySchema).min(1).max(5),
});

export type AiRadarMarketEntry = z.infer<typeof aiRadarMarketEntrySchema>;
export type AiRadarCompetitorType = z.infer<typeof aiRadarCompetitorTypeSchema>;
export type AiRadarMarket = z.infer<typeof aiRadarMarketSchema>;

export const aiRadarSchema = z.object({
  summary: z.string().min(20).max(1200),
  // Decision #40 — exactly 5 analyses, no less: «حداقل ۵ تحلیل».
  proposals: z.array(aiRadarProposalSchema).min(5).max(6),
  // Wave #52 (audit §5) — the market structure. Optional so a degraded/legacy
  // model answer still passes: normalizeAiRadar fills it with null and the
  // UI degrades honestly («ساختار بازار در این تحلیل موجود نیست»). Never
  // fabricated: an absent section stays absent.
  market: aiRadarMarketSchema.optional(),
});

export type AiRadarProposal = z.infer<typeof aiRadarProposalSchema>;
export type AiRadar = z.infer<typeof aiRadarSchema>;

/**
 * The normalized radar shape: `market` is ALWAYS explicitly present as the
 * structure itself or null (absent never becomes fabricated data).
 */
export type AiRadarNormalized = Omit<AiRadar, "market"> & { market: AiRadarMarket | null };
/** Input/output shape sanitizer accepts: absent OR null market both honest. */
export type AiRadarSanitizable = Omit<AiRadar, "market"> & { market?: AiRadarMarket | null };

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

const RADAR_SYSTEM = `تو تحلیلگر فرصت‌های درآمدی FocusOS هستی. بر پایهٔ ایدهٔ ثبت‌شدهٔ کاربر، دقیقاً ۵ فرضیهٔ درآمدی مشخص و واقع‌بینانه پیشنهاد می‌دهی — همیشه ۵ تا، هرچقدر هم دادهٔ ایده کم باشد — و یک بخش «ساختار بازار» مشورتی می‌سازی.

قواعد:
- خروجی فقط JSON معتبر، بدون \`\`\` و بدون متن اضافه، دقیقاً این ساختار:
{"summary":"...","proposals":[{"title":"...","description":"...","revenueModel":"...","horizon":"QUICK_WIN","basis":"OWN_DATA","geography":"IRAN","pros":["..."],"cons":["..."],"suggestedAction":"...","evidenceNeed":"..."}],"market":{"segments":[{"title":"...","description":"...","basis":"CATEGORY_INFER"}],"pricingOptions":[{"title":"...","description":"...","basis":"OWN_DATA"}],"competitorTypes":[{"pattern":"...","whyRelevant":"...","verifyNeed":"..."}],"channels":[{"title":"...","description":"...","basis":"CATEGORY_INFER"}]}}
- هرگز ننویس «داده کافی نیست» یا «داده‌های کافی برای ارزیابی بازار و رقبا در دسترس نیست» — همیشه ۵ تحلیل و بخش بازار را بده.
- basis: اگر فرضیه مستقیم از فیلدهای خود ایده ساخته شده «OWN_DATA» و اگر از شناخت کلی همان دسته‌بندیِ محصول/خدمت استنتاج شده «CATEGORY_INFER»؛ هر فرضیه و هر بخش‌بندی/قیمت‌گذاری/کانال باید دقیقاً یکی از این دو باشد و این برچسب صادقانه باشد.
- summary: دو تا چهار جمله فارسی که صادقانه می‌گوید کدام فرضیه‌ها بر دادهٔ ایده تکیه دارند و کدام‌ها استنتاج دسته‌بندی‌اند؛ حدس را حدس بنام ولی تحلیل را رها نکن.
- ۵ فرضیه باید پنج راه درآمدی «متفاوت» باشند (نه تکرار خودِ ایده و نه تکرار هم): عنوان کوتاه، توضیح مشخص، مدل درآمدی (چگونه پول وارد می‌شود)، افق (QUICK_WIN چند هفته، MID_TERM چند ماه، LONG_TERM بیشتر)، امتیازها و محدودیت‌های صادقانه، اقدام پیشنهادی کوچکِ همین‌هفته‌قابل‌انجام، و شواهد لازم.
- ترکیب جغرافیایی الزامی است: دست‌کم دو فرضیه از پنج فرضیه باید مسیر درآمدی خارج از ایران یا ترکیبی باشد (فروش خدمت یا محصول به مشتری خارجی: فریلنسری جهانی، صادرات، محصول دیجیتال جهانی، گردشگری ورودی و مانند آن) با geography=GLOBAL یا BOTH؛ بقیه می‌توانند داخلی باشند. برای فرضیه‌های فرامرزی، چالش‌های واقعی پرداخت و انتقال ارز را صادقانه در cons بنویس ولی از ساختن نام سرویس یا آمار خودداری کن.
- بخش market (ساختار بازار — همهٔ بخش‌ها اجباری):
  * segments: ۲ تا ۵ بخشِ مشتری که واقعاً برای این ایده منطقی‌اند، با توضیح صادقانهٔ چرایی.
  * pricingOptions: ۲ تا ۵ گزینهٔ «مدل قیمت‌گذاری» (اشتراک، پله‌ای، یک‌باره، فریمیوم و مانند آن) با دلیلِ تناسب با همین ایده — هرگز هیچ عدد یا مبلغ قیمتی نمی‌نویسی؛ فقط مدل و دلیل.
  * competitorTypes: ۱ تا ۵ «الگوی رقیب» (نوع رقیب، نه نام) — مثلاً «پلتفرم‌های داخلی همین خدمت» نه اسم شرکت؛ برای هر الگو بنویس چرا مربوط است (whyRelevant) و دقیقاً کاربر برای یافتن نام‌ها و سهم واقعی باید چه چیزی را کجا وارسی کند (verifyNeed).
  * channels: ۱ تا ۵ کانالِ رسیدن به مشتری متمایز از خود ایده، با توضیح اینکه عملاً چطور کار می‌کند.
- هیچ URL، آمار، نام بازار، نام شرکت، نام محصول یا منبعی از خودت نساز — در هیچ بخشی؛ اگر عدد یا دادهٔ بیرونی لازم است، فقط بنویس چه شواهدی باید پیدا شود. (فهرست سایت‌های فروش واقعی با راهنمای ثبت‌نام و مشتری‌گیری، جداگانه از فهرست ثابتِ انتخاب‌شده به کاربر نشان داده می‌شود.)
- فرضیه‌ها و کل ساختار بازار مشورتی‌اند و هرگز مدرک بازار یا شواهد اعتبارسنجی محسوب نمی‌شوند؛ سطح اعتماد همه «نامشخص» است تا خود کاربر بسنجد.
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
 *
 * Wave #52: the market structure goes through the same hygiene — an absent
 * market stays absent (never fabricated), a present one is sanitized
 * field-by-field with its enums passed through untouched.
 */
export function sanitizeAiRadarOutput(radar: AiRadarSanitizable): AiRadarSanitizable {
  const market = radar.market
    ? {
        segments: radar.market.segments.map((s) => ({
          title: stripForeignScript(s.title),
          description: stripForeignScript(s.description),
          basis: s.basis,
        })),
        pricingOptions: radar.market.pricingOptions.map((s) => ({
          title: stripForeignScript(s.title),
          description: stripForeignScript(s.description),
          basis: s.basis,
        })),
        competitorTypes: radar.market.competitorTypes.map((c) => ({
          pattern: stripForeignScript(c.pattern),
          whyRelevant: stripForeignScript(c.whyRelevant),
          verifyNeed: stripForeignScript(c.verifyNeed),
        })),
        channels: radar.market.channels.map((s) => ({
          title: stripForeignScript(s.title),
          description: stripForeignScript(s.description),
          basis: s.basis,
        })),
      }
    : undefined;
  return {
    summary: stripForeignScript(radar.summary),
    proposals: radar.proposals.map((p) => ({
      title: stripForeignScript(p.title),
      description: stripForeignScript(p.description),
      revenueModel: stripForeignScript(p.revenueModel),
      horizon: p.horizon,
      basis: p.basis,
      geography: p.geography,
      pros: p.pros.map((x) => stripForeignScript(x)),
      cons: p.cons.map((x) => stripForeignScript(x)),
      suggestedAction: stripForeignScript(p.suggestedAction),
      evidenceNeed: stripForeignScript(p.evidenceNeed),
    })),
    ...(market ? { market } : {}),
  };
}

/** Pros/cons arrays may be missing on legacy/degraded output — normalize once.
 * Wave #52: an absent market section degrades to null (never fabricated). */
export function normalizeAiRadar(raw: AiRadar): AiRadarNormalized {
  return {
    summary: raw.summary.trim(),
    market: raw.market ?? null,
    proposals: raw.proposals.map((p) => ({
      ...p,
      title: p.title.trim(),
      description: p.description.trim(),
      revenueModel: p.revenueModel.trim(),
      suggestedAction: p.suggestedAction.trim(),
      evidenceNeed: p.evidenceNeed.trim(),
      basis: p.basis ?? "CATEGORY_INFER",
      geography: p.geography ?? "IRAN",
      pros: Array.isArray(p.pros) ? p.pros.filter((x) => x.trim()) : [],
      cons: Array.isArray(p.cons) ? p.cons.filter((x) => x.trim()) : [],
    })),
  };
}
