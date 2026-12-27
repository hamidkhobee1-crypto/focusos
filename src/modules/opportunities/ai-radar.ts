/**
 * AI radar engine (decision #37, upgraded #40/#44, wave #52) — the
 * professional core of the «رادار فرصت‌های درآمدی». This module turns the
 * user's OWN recorded idea (and profile) into 1–6 revenue-opportunity
 * hypotheses through the existing honest AI chain.
 *
 * Wave 0.29.0 — master-upgrade P0 honesty upgrades:
 * - The FORCED five-hypotheses quota is gone: the count follows the DATA
 *   (1..6). The old contract ordered the model to never say the data is
 *   insufficient and to always deliver 5 analyses — a fabrication pressure.
 * - The mandatory 2-cross-border geography mix is gone: geography stays an
 *   honest per-proposal label chosen from the idea + the user's real
 *   constraints (e.g. cross-border payment restrictions).
 * - The radar input is ENRICHED: the idea's deep profile (revenuePaths,
 *   competitors, strengths/weaknesses, acquisition channels, …) and the
 *   user's Personal Operating Profile (skills, hours, budget, devices,
 *   constraints) ride the prompt — no new schema, only existing columns.
 * - Zero-recommendation honesty: a deterministic INPUT gate (pure helpers
 *   here) lets the route answer an honest insufficient-input envelope with
 *   ZERO proposals and ZERO model calls when the idea carries no substance.
 * - Evidence reporting: `computeEvidenceBasis` + `computeRadarGaps` report
 *   exactly what the analysis rests on (confirmed/researched/extracted
 *   field counts from the provenance ledger + profile fields) and what is
 *   missing — deterministic, never model-invented.
 * - Concept separation (P0): `channels` in the market structure are
 *   ACQUISITION channels (where customers are found, how first contact
 *   happens) — distinct from the REVENUE MODEL of each proposal and from
 *   the static MARKETPLACE directory (a separate module).
 *
 * Honesty rules (same DNA as insight/suggest-scores):
 * - The model only sees the user's real recorded idea + profile fields.
 * - Output is ADVISORY: proposals are labeled speculative, never carry a
 *   fabricated URL/source, and every proposal must state which evidence the
 *   user should seek next.
 * - Nothing is persisted here — the route answers with proposals only; the
 *   user reviews and explicitly saves (sourceType AI, credibility UNKNOWN).
 * - Every failure mode degrades honestly (503/502 with clean Persian copy).
 *
 * This module is pure: schema + prompt builders + output hygiene. The route
 * (/api/opportunities/radar) gathers the idea + settings, runs the model
 * chain, maps failures; the UI renders proposal cards with an explicit
 * «پیش‌ثبت».
 */

import { z } from "zod";
import { hardenSystemPrompt, sanitizeUntrustedText } from "@/lib/ai/guard";
import { stripForeignScript, type LlmMessage } from "@/lib/ai/helpers";
import { parseFieldSources } from "@/lib/provenance";

/** Revenue horizon of a hypothesis — shown as a badge, stored in notes on save. */
export const RADAR_HORIZONS = ["QUICK_WIN", "MID_TERM", "LONG_TERM"] as const;
export type RadarHorizon = (typeof RADAR_HORIZONS)[number];

export const RADAR_HORIZON_LABELS: Record<RadarHorizon, string> = {
  QUICK_WIN: "برد سریع",
  MID_TERM: "میان‌مدت",
  LONG_TERM: "بلندمدت",
};

/**
 * Wave 0.29.0 — the honest basis of every proposal stays: OWN_DATA when the
 * hypothesis is grounded in the idea's/profile's own fields, CATEGORY_INFER
 * when it rests on category-level reasoning. What changed: the count no
 * longer pads to a quota — the model builds only what the data supports
 * (1..6), and the route refuses to even call the model when the idea is too
 * thin to ground anything.
 */
export const RADAR_BASES = ["OWN_DATA", "CATEGORY_INFER"] as const;
export type RadarBasis = (typeof RADAR_BASES)[number];

export const RADAR_BASIS_LABELS: Record<RadarBasis, string> = {
  OWN_DATA: "بر پایهٔ دادهٔ ایده",
  CATEGORY_INFER: "استنتاج دسته‌بندی",
};

/**
 * Honest geography of each hypothesis: IRAN (داخلی), GLOBAL (فرامرزی) or
 * BOTH (ترکیبی) — now CHOSEN from the idea + the user's real constraints
 * instead of a mandated minimum count of cross-border hypotheses. The badge
 * stays on every proposal so the user always sees the honest geography.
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
  // Wave 0.29.0 (master-upgrade P0) — the count follows the DATA: 1..6. The
  // old `min(5)` + the «never say the data is insufficient» prompt line were
  // a fabrication pressure; a real zero lives in the route's deterministic
  // insufficient-input gate (never a fabricated thin-but-five analysis).
  proposals: z.array(aiRadarProposalSchema).min(1).max(6),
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

/**
 * The idea fields the radar is allowed to see — all user-owned, sanitized.
 * Wave 0.29.0 (P0-6): the DEEP profile columns ride along (all plain
 * string/JSON-text columns — no new schema). Legacy callers/tests may omit
 * them; absent = honestly absent, never guessed.
 */
export interface RadarIdeaInput {
  title: string;
  description: string;
  problem: string;
  targetCustomer: string;
  revenueModel: string;
  category: string;
  tags: string;
  // Deep profile (Idea columns, wave 57/67) — JSON-array TEXT or plain TEXT.
  capitalNotes?: string;
  difficultyNotes?: string;
  riskNotes?: string;
  researchLinks?: string; // JSON [{title,url}]
  revenuePaths?: string; // JSON [{model,pricing,notes}]
  features?: string; // JSON [{title,detail}]
  competitors?: string; // JSON [{name,url,capabilities,pros,cons}]
  strengths?: string; // JSON [{point,why}]
  weaknesses?: string; // JSON [{point,fix}]
  productionSteps?: string; // JSON [{stage,detail}]
  advertisingChannels?: string; // JSON [{channel,tactic,notes}]
  acquisitionChannels?: string; // JSON [{channel,approach,notes}]
  // Provenance ledger (Idea.fieldSources) — feeds computeEvidenceBasis.
  fieldSources?: string | null;
}

/**
 * The Personal Operating Profile slice the radar may see (UserSettings
 * columns — P0-6). Empty/0/UNKNOWN values are honestly omitted from the
 * prompt; they never become fabricated personalization.
 */
export interface RadarProfileInput {
  skills: string; // JSON string[]
  weeklyFreeHours: number; // 0 = unknown
  budgetCap: number; // minor currency units, 0 = unknown
  currency: string; // e.g. TOMAN
  devices: string;
  experienceLevel: string; // BEGINNER..EXPERT | UNKNOWN
  automationLevel: string; // LOW|MEDIUM|HIGH | UNKNOWN
  constraints: string;
  projectPreferences: string;
  shortTermGoals: string;
  longTermGoals: string;
  // ── Revenue Profile completion (P1-W2, wave 0.31.0 — §7.1) ──
  // Empty = honest "not provided yet"; computeProfileGaps names them.
  languages: string;
  marketRegion: string;
  paymentConstraints: string;
  availableResources: string;
}

/* --------------------- P0 pure helpers (no DB, no net) --------------------- */

/**
 * Deterministic input-richness gate: the route calls the model ONLY when the
 * idea carries a title AND at least 40 substantive chars across the four
 * grounding fields (description/problem/targetCustomer/revenueModel).
 * Below that, a model analysis would rest on nothing — the honest answer is
 * ZERO proposals with the exact gap list (computeRadarGaps).
 */
export const RADAR_MIN_SUBSTANTIVE_CHARS = 40;

export function radarInputIsSufficient(idea: Pick<RadarIdeaInput, "title" | "description" | "problem" | "targetCustomer" | "revenueModel">): boolean {
  const substantive = [idea.description, idea.problem, idea.targetCustomer, idea.revenueModel]
    .map((v) => (v ?? "").trim().length)
    .reduce((a, b) => a + b, 0);
  return idea.title.trim().length > 0 && substantive >= RADAR_MIN_SUBSTANTIVE_CHARS;
}

/**
 * The exact, deterministic list of what is missing for an analysis — shown
 * to the user verbatim (never invented by the model).
 */
export function computeRadarGaps(idea: RadarIdeaInput): string[] {
  const gaps: string[] = [];
  if (!idea.title.trim()) gaps.push("عنوان ایده ثبت نشده است.");
  if ((idea.description ?? "").trim().length < 30)
    gaps.push("توصیف ایده کوتاه یا خالی است — حداقل دو سه جملهٔ مشخص بنویسید.");
  if (!(idea.problem ?? "").trim()) gaps.push("مسئلهٔ مشتری ثبت نشده است.");
  if (!(idea.targetCustomer ?? "").trim()) gaps.push("مشتری هدف ثبت نشده است.");
  if (!(idea.revenueModel ?? "").trim()) gaps.push("مدل درآمدی (حتی حدسی) ثبت نشده است.");
  if (!(idea.category ?? "").trim()) gaps.push("دسته‌بندی ثبت نشده است — بدون آن مارکت‌پلیس مرتبط یافت نمی‌شود.");
  return gaps;
}

/** How many profile fields carry a real value (0/empty/UNKNOWN = absent). */
export function countProvidedProfileFields(profile: RadarProfileInput | null | undefined): number {
  if (!profile) return 0;
  let n = 0;
  try {
    const parsed: unknown = JSON.parse(profile.skills || "[]");
    if (Array.isArray(parsed) && parsed.some((s) => typeof s === "string" && s.trim())) n += 1;
  } catch {
    /* absent */
  }
  if (profile.weeklyFreeHours > 0) n += 1;
  if (profile.budgetCap > 0) n += 1;
  if (profile.devices?.trim()) n += 1;
  if (profile.experienceLevel && profile.experienceLevel !== "UNKNOWN") n += 1;
  if (profile.automationLevel && profile.automationLevel !== "UNKNOWN") n += 1;
  if (profile.constraints?.trim()) n += 1;
  if (profile.projectPreferences?.trim()) n += 1;
  if (profile.shortTermGoals?.trim()) n += 1;
  if (profile.longTermGoals?.trim()) n += 1;
  // P1-W2 (0.31.0) — the four revenue-profile fields count too.
  if (profile.languages?.trim()) n += 1;
  if (profile.marketRegion?.trim()) n += 1;
  if (profile.paymentConstraints?.trim()) n += 1;
  if (profile.availableResources?.trim()) n += 1;
  return n;
}

/**
 * The deterministic §7.1 profile gaps — profile information whose absence
 * MATERIALLY changes a revenue recommendation (time, money, ability to
 * deliver, market access, payment rails). Shown to the user verbatim next
 * to the radar output; the model never invents around them.
 */
export function computeProfileGaps(profile: RadarProfileInput | null | undefined): string[] {
  const gaps: string[] = [];
  if (!profile) {
    gaps.push("پروفایل عملیاتی شخصی کامل نشده است — ساعت‌ها، بودجه و مهارت‌ها از تنظیمات خوانده نمی‌شوند.");
    return gaps;
  }
  if (!(profile.weeklyFreeHours > 0))
    gaps.push("ساعت‌های آزاد هفتگی ثبت نشده است — بدون آن توصیهٔ حجم کار واقع‌بینانه ممکن نیست.");
  if (!(profile.budgetCap > 0))
    gaps.push("سقف بودجه ثبت نشده است — بدون آن توصیهٔ مسیر درآمدی با منابع واقعی نمی‌شود.");
  try {
    const parsed: unknown = JSON.parse(profile.skills || "[]");
    const real = Array.isArray(parsed) && parsed.some((s) => typeof s === "string" && s.trim());
    if (!real) gaps.push("مهارت‌ها ثبت نشده‌اند — تناسب کاری پیشنهادها قابل سنجش نیست.");
  } catch {
    gaps.push("مهارت‌ها ثبت نشده‌اند — تناسب کاری پیشنهادها قابل سنجش نیست.");
  }
  if (!profile.constraints?.trim())
    gaps.push("محدودیت‌های زمانی/فنی ثبت نشده‌اند — ریسک‌های اجرایی پنهان می‌مانند.");
  if (!profile.marketRegion?.trim())
    gaps.push("بازهٔ بازار (داخلی/جهانی) ثبت نشده است — انتخاب کانال و پلتفرم مبهم می‌ماند.");
  if (!profile.paymentConstraints?.trim())
    gaps.push("محدودیت‌های دریافت پول ثبت نشده‌اند — مدل‌های درآمدی غیرممکن ممکن است پیشنهاد شوند.");
  return gaps;
}

/** Deterministic evidence summary of what the analysis actually rests on. */
export interface RadarEvidenceBasis {
  confirmedFields: number;
  researchedFields: number;
  extractedFields: number;
  inferredOrEstimatedFields: number;
  trackedFields: number;
  profileFields: number;
}

export function computeEvidenceBasis(
  fieldSources: string | null | undefined,
  profile: RadarProfileInput | null | undefined
): RadarEvidenceBasis {
  const ledger = parseFieldSources(fieldSources);
  const basis: RadarEvidenceBasis = {
    confirmedFields: 0,
    researchedFields: 0,
    extractedFields: 0,
    inferredOrEstimatedFields: 0,
    trackedFields: Object.keys(ledger).length,
    profileFields: countProvidedProfileFields(profile),
  };
  for (const entry of Object.values(ledger)) {
    if (entry.tag === "USER_CONFIRMED") basis.confirmedFields += 1;
    else if (entry.tag === "RESEARCHED") basis.researchedFields += 1;
    else if (entry.tag === "EXTRACTED") basis.extractedFields += 1;
    else if (entry.tag === "INFERRED" || entry.tag === "ESTIMATED") basis.inferredOrEstimatedFields += 1;
  }
  return basis;
}

/** The Persian sentence the UI renders above the proposals. */
export function buildRadarEvidenceNote(basis: RadarEvidenceBasis): string {
  const parts: string[] = [];
  if (basis.confirmedFields > 0)
    parts.push(`${basis.confirmedFields} فیلد تأییدشدهٔ خودتان`);
  if (basis.researchedFields > 0)
    parts.push(`${basis.researchedFields} فیلد تحقیق‌شدهٔ دارای منبع`);
  if (basis.extractedFields > 0)
    parts.push(`${basis.extractedFields} فیلد استخراج‌شدهٔ تأییدنشده`);
  if (basis.inferredOrEstimatedFields > 0)
    parts.push(`${basis.inferredOrEstimatedFields} فیلد استنباطی/برآوردی`);
  const fieldPart = parts.length ? parts.join("، ") : "هیچ فیلد ثبت‌شدهٔ تأییدشده‌ای";
  const profilePart =
    basis.profileFields > 0
      ? ` و ${basis.profileFields} فیلد از پروفایل شخصی شما`
      : " و بدون هیچ دادهٔ پروفایل شخصی";
  return `پایهٔ شواهد این تحلیل: ${fieldPart}${profilePart} — فرضیه‌ها مشورتی‌اند و هرگز مدرک بازار نیستند.`;
}

const RADAR_SYSTEM = `تو تحلیلگر فرصت‌های درآمدی FocusOS هستی. بر پایهٔ ایدهٔ ثبت‌شدهٔ کاربر (و در صورت ارائه، پروفایل شخصی او)، بین ۱ تا ۶ فرضیهٔ درآمدیِ مشخص و واقع‌بینانه پیشنهاد می‌دهی — تعداد فرضیه‌ها تابعِ داده است، نه سهمیه — و اگر داده برایش معقول باشد، یک بخش «ساختار بازار» مشورتی می‌سازی.

قواعد:
- خروجی فقط JSON معتبر، بدون \`\`\` و بدون متن اضافه، دقیقاً این ساختار:
{"summary":"...","proposals":[{"title":"...","description":"...","revenueModel":"...","horizon":"QUICK_WIN","basis":"OWN_DATA","geography":"IRAN","pros":["..."],"cons":["..."],"suggestedAction":"...","evidenceNeed":"..."}],"market":{"segments":[{"title":"...","description":"...","basis":"CATEGORY_INFER"}],"pricingOptions":[{"title":"...","description":"...","basis":"OWN_DATA"}],"competitorTypes":[{"pattern":"...","whyRelevant":"...","verifyNeed":"..."}],"channels":[{"title":"...","description":"...","basis":"CATEGORY_INFER"}]}}
- تعداد فرضیه‌ها (۱ تا ۶) را از داده بگیر: فقط به اندازه‌ای فرضیه بساز که از فیلدهای ایده/پروفایل پشتوانه می‌گیرند؛ فرضیهٔ تزئینی برای پر کردن سهمیه نساز؛ اگر فقط یک مسیر معتبر است، همان یک را بده.
- اگر داده‌ها برای بخشی از تحلیل کافی نیست، همان را در summary صادقانه نام‌ببر (مثلاً «مدل درآمدی ثبت نشده»)؛ گمان را گمان بنام ولی تحلیلِ ممکن را رها نکن.
- basis: اگر فرضیه مستقیم از فیلدهای خود ایده ساخته شده «OWN_DATA» و اگر از شناخت کلی همان دسته‌بندیِ محصول/خدمت استنتاج شده «CATEGORY_INFER»؛ هر فرضیه و هر بخش‌بندی/قیمت‌گذاری/کانال باید دقیقاً یکی از این دو باشد و این برچسب صادقانه باشد.
- summary: دو تا چهار جمله فارسی که صادقانه می‌گوید کدام فرضیه‌ها بر دادهٔ ایده تکیه دارند، کدام‌ها استنتاج دسته‌بندی‌اند و چه چیزی ثبت نشده/کم است؛ حدس را حدس بنام ولی تحلیل را رها نکن.
- هر فرضیه باید یک راه درآمدی «متمایز» باشد (نه تکرار خودِ ایده و نه تکرار هم): عنوان کوتاه، توضیح مشخص، مدل درآمدی (چگونه پول وارد می‌شود — مفهومی جدا از «کانال جذب مشتری» و جدا از «محل فروش/مارکت‌پلیس»)، افق (QUICK_WIN چند هفته، MID_TERM چند ماه، LONG_TERM بیشتر)، امتیازها و محدودیت‌های صادقانه، اقدام پیشنهادی کوچکِ همین‌هفته‌قابل‌انجام، و شواهد لازم.
- geography را از خود ایده و محدودیت‌های واقعی کاربر انتخاب کن (IRAN/GLOBAL/BOTH) و هیچ حداقل اجباری برای ترکیب جغرافیایی نیست: برای فرضیه‌های فرامرزی چالش‌های واقعی پرداخت و انتقال ارز را صادقانه در cons بنویس ولی از ساختن نام سرویس یا آمار خودداری کن؛ اگر محصول/خدمت کاملاً محلی است، GLOBAL را تحمیل نکن.
- اگر پروفایل شخصی کاربر ارائه شده (مهارت‌ها، ساعت‌های آزاد، بودجه، تجربه، محدودیت‌ها)، فرضیه‌ها و اقدام پیشنهادی باید با همین منابع واقعی سازگار باشند؛ اگر پروفایل خالی است، در summary صادقانه بنویس تحلیل بدون پروفایل شخصی انجام شده است.
- بخش market (ساختار بازار) اختیاری است: فقط وقتی دادهٔ ایده برای چهار بلوکِ معقول کافی است آن را بده؛ در غیر این صورت کل بخش را از خروجی حذف کن — هیچ بلوکی را نیمه‌جعلی پر نکن. اگر بخش را می‌دهی:
  * segments: ۲ تا ۵ بخشِ مشتری که واقعاً برای این ایده منطقی‌اند، با توضیح صادقانهٔ چرایی.
  * pricingOptions: ۲ تا ۵ گزینهٔ «مدل قیمت‌گذاری» (اشتراک، پله‌ای، یک‌باره، فریمیوم و مانند آن) با دلیلِ تناسب با همین ایده — هرگز هیچ عدد یا مبلغ قیمتی نمی‌نویسی؛ فقط مدل و دلیل.
  * competitorTypes: ۱ تا ۵ «الگوی رقیب» (نوع رقیب، نه نام) — مثلاً «پلتفرم‌های داخلی همین خدمت» نه اسم شرکت؛ برای هر الگو بنویس چرا مربوط است (whyRelevant) و دقیقاً کاربر برای یافتن نام‌ها و سهم واقعی باید چه چیزی را کجا وارسی کند (verifyNeed).
  * channels = «کانال جذب مشتری» (۱ تا ۵): مشتری کجا پیدا می‌شود، چطور اولین تماس برقرار می‌شود و پیام اول چیست — این مفهوم از «مدل درآمدی» فرضیه‌ها و از «مارکت‌پلیس» (فهرست ثابتِ جداگانهٔ محلِ لیست‌شدن محصول) متمایز است.
- هیچ URL، آمار، نام بازار، نام شرکت، نام محصول یا منبعی از خودت نساز — در هیچ بخشی؛ استثنا: رقیب/منبعی که خود کاربر در ایده ثبت کرده (اینها دادهٔ واقعی اوست نه ساختهٔ تو)؛ اگر عدد یا دادهٔ بیرونی لازم است، فقط بنویس چه شواهدی باید پیدا شود. (فهرست مارکت‌پلیس‌های واقعیِ مرتبط با دستهٔ ایده با راهنمای ثبت‌نام و مشتری‌گیری، جداگانه و از فهرست ثابت نمایش داده می‌شود.)
- فرضیه‌ها و کل ساختار بازار مشورتی‌اند و هرگز مدرک بازار یا شواهد اعتبارسنجی محسوب نمی‌شوند؛ سطح اعتماد همه «نامشخص» است تا خود کاربر بسنجد.
- فقط فارسی بنویس.`;

/* --------------------- prompt-input builders (pure) --------------------- */

/** Shared sanitizer for prompt data lines (same hygiene as form-suggest). */
function cleanText(value: string | undefined | null, maxLen: number): string {
  const v = (value ?? "").trim();
  return v ? sanitizeUntrustedText(v, maxLen).text : "";
}

/** Defensive parse of the idea's JSON-array TEXT columns (never throws). */
function parseJsonRecords(raw: string | undefined): Record<string, unknown>[] {
  if (!raw || !raw.trim()) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((x): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x))
      .slice(0, 4);
  } catch {
    return [];
  }
}

function recordStr(rec: Record<string, unknown>, key: string): string {
  return typeof rec[key] === "string" ? (rec[key] as string).trim() : "";
}

/**
 * Render the idea's deep profile (waves 57/67 columns) into bounded prompt
 * lines. Every value is user-recorded data; absent columns render nothing —
 * never fabricated (P0-6).
 */
function renderIdeaDeepFields(idea: RadarIdeaInput): string[] {
  const lines: string[] = [];
  if (idea.capitalNotes?.trim()) lines.push(`یادداشت سرمایه: ${cleanText(idea.capitalNotes, 300)}`);
  if (idea.difficultyNotes?.trim()) lines.push(`یادداشت دشواری: ${cleanText(idea.difficultyNotes, 300)}`);
  if (idea.riskNotes?.trim()) lines.push(`یادداشت ریسک: ${cleanText(idea.riskNotes, 300)}`);
  const revPaths = parseJsonRecords(idea.revenuePaths)
    .map((r) =>
      [recordStr(r, "model"), recordStr(r, "pricing") ? `قیمت‌گذاری: ${recordStr(r, "pricing")}` : "", recordStr(r, "notes")]
        .filter(Boolean)
        .join(" — ")
    )
    .filter(Boolean);
  if (revPaths.length) lines.push(`مسیرهای درآمدی ثبت‌شده: ${revPaths.map((x) => cleanText(x, 160)).join(" | ")}`);
  const features = parseJsonRecords(idea.features)
    .map((r) => [recordStr(r, "title"), recordStr(r, "detail")].filter(Boolean).join(": "))
    .filter(Boolean);
  if (features.length) lines.push(`ویژگی‌های محصول: ${features.map((x) => cleanText(x, 140)).join(" | ")}`);
  const competitors = parseJsonRecords(idea.competitors)
    .map((r) =>
      [recordStr(r, "name"), recordStr(r, "url") ? `(${recordStr(r, "url")})` : "", recordStr(r, "capabilities")]
        .filter(Boolean)
        .join(" ")
    )
    .filter(Boolean);
  if (competitors.length)
    lines.push(`رقبای ثبت‌شدهٔ خود کاربر (با منبع در صورت وجود): ${competitors.map((x) => cleanText(x, 180)).join(" | ")}`);
  const strengths = parseJsonRecords(idea.strengths)
    .map((r) => [recordStr(r, "point"), recordStr(r, "why") ? `چرا: ${recordStr(r, "why")}` : ""].filter(Boolean).join(" — "))
    .filter(Boolean);
  if (strengths.length) lines.push(`نقاط قوت: ${strengths.map((x) => cleanText(x, 140)).join(" | ")}`);
  const weaknesses = parseJsonRecords(idea.weaknesses)
    .map((r) => {
      const point = recordStr(r, "point");
      const fix = recordStr(r, "fix");
      return fix ? `${point} (اصلاح: ${fix})` : point;
    })
    .filter(Boolean);
  if (weaknesses.length) lines.push(`نقاط ضعف: ${weaknesses.map((x) => cleanText(x, 140)).join(" | ")}`);
  const steps = parseJsonRecords(idea.productionSteps)
    .map((r) => [recordStr(r, "stage"), recordStr(r, "detail")].filter(Boolean).join(": "))
    .filter(Boolean);
  if (steps.length) lines.push(`گام‌های تولید/عرضه: ${steps.map((x) => cleanText(x, 140)).join(" | ")}`);
  const ads = parseJsonRecords(idea.advertisingChannels)
    .map((r) => [recordStr(r, "channel"), recordStr(r, "tactic")].filter(Boolean).join(": "))
    .filter(Boolean);
  if (ads.length) lines.push(`کانال‌های تبلیغ احتمالی: ${ads.map((x) => cleanText(x, 140)).join(" | ")}`);
  const acq = parseJsonRecords(idea.acquisitionChannels)
    .map((r) => [recordStr(r, "channel"), recordStr(r, "approach")].filter(Boolean).join(": "))
    .filter(Boolean);
  if (acq.length) lines.push(`راه‌های جذب مشتری ثبت‌شده: ${acq.map((x) => cleanText(x, 140)).join(" | ")}`);
  const links = parseJsonRecords(idea.researchLinks)
    .map((r) => [recordStr(r, "title"), recordStr(r, "url")].filter(Boolean).join(" — "))
    .filter(Boolean);
  if (links.length) lines.push(`پیوندهای پژوهش ثبت‌شده: ${links.map((x) => cleanText(x, 160)).join(" | ")}`);
  return lines;
}

const PROFILE_LEVEL_LABELS: Record<string, string> = {
  BEGINNER: "مبتدی",
  INTERMEDIATE: "متوسط",
  EXPERIENCED: "باتجربه",
  EXPERT: "متخصص",
  LOW: "کم",
  MEDIUM: "متوسط",
  HIGH: "زیاد",
};

/**
 * The sanitized Personal-Operating-Profile block (P0-6): only fields that
 * actually carry a value render; empty/0/UNKNOWN stay absent — the prompt
 * never receives fabricated personalization. Empty string = no profile.
 */
export function buildRadarProfileBlock(profile: RadarProfileInput | null | undefined): string {
  if (!profile) return "";
  const lines: string[] = [];
  try {
    const parsed: unknown = JSON.parse(profile.skills || "[]");
    const skills = Array.isArray(parsed)
      ? parsed.filter((s): s is string => typeof s === "string" && s.trim().length > 0).slice(0, 8)
      : [];
    if (skills.length) lines.push(`مهارت‌ها: ${skills.map((s) => cleanText(s, 40)).join("، ")}`);
  } catch {
    /* absent */
  }
  if (profile.weeklyFreeHours > 0) lines.push(`ساعت‌های آزاد هفتگی: ${profile.weeklyFreeHours}`);
  if (profile.budgetCap > 0)
    lines.push(`سقف بودجه: ${profile.budgetCap.toLocaleString("en-US")} (${profile.currency || "TOMAN"})`);
  if (profile.devices?.trim()) lines.push(`ابزار/دستگاه‌ها: ${cleanText(profile.devices, 120)}`);
  if (profile.experienceLevel && profile.experienceLevel !== "UNKNOWN")
    lines.push(`سطح تجربه: ${PROFILE_LEVEL_LABELS[profile.experienceLevel] ?? profile.experienceLevel}`);
  if (profile.automationLevel && profile.automationLevel !== "UNKNOWN")
    lines.push(`سطح اتوماسیون موردعلاقه: ${PROFILE_LEVEL_LABELS[profile.automationLevel] ?? profile.automationLevel}`);
  if (profile.constraints?.trim()) lines.push(`محدودیت‌ها: ${cleanText(profile.constraints, 300)}`);
  if (profile.projectPreferences?.trim()) lines.push(`ترجیحات پروژه: ${cleanText(profile.projectPreferences, 200)}`);
  if (profile.shortTermGoals?.trim()) lines.push(`اهداف کوتاه‌مدت: ${cleanText(profile.shortTermGoals, 200)}`);
  if (profile.longTermGoals?.trim()) lines.push(`اهداف بلندمدت: ${cleanText(profile.longTermGoals, 200)}`);
  // P1-W2 (0.31.0) — the revenue-profile fields ride the prompt too, with
  // the same real-values-only rule: empty stays absent, never fabricated.
  if (profile.languages?.trim()) lines.push(`زبان‌ها: ${cleanText(profile.languages, 120)}`);
  if (profile.marketRegion?.trim()) lines.push(`بازهٔ بازار: ${cleanText(profile.marketRegion, 120)}`);
  if (profile.paymentConstraints?.trim()) lines.push(`محدودیت‌های دریافت پول: ${cleanText(profile.paymentConstraints, 200)}`);
  if (profile.availableResources?.trim()) lines.push(`منابع در دسترس: ${cleanText(profile.availableResources, 200)}`);
  return lines.join("\n");
}

/** Build the two-message prompt for one idea (+ optional profile, P0-6). */
export function buildAiRadarMessages(idea: RadarIdeaInput, profile?: RadarProfileInput | null): LlmMessage[] {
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
    idea.title.trim() ? `عنوان ایده: ${cleanText(idea.title, 200)}` : "",
    idea.category ? `دسته: ${cleanText(idea.category, 100)}` : "",
    tags.length ? `برچسب‌ها: ${tags.map((t) => cleanText(t, 40)).filter(Boolean).join("، ")}` : "",
    idea.description ? `توصیف: ${cleanText(idea.description, 800)}` : "",
    idea.problem ? `مسئله: ${cleanText(idea.problem, 800)}` : "",
    idea.targetCustomer ? `مشتری هدف: ${cleanText(idea.targetCustomer, 500)}` : "",
    idea.revenueModel ? `مدل درآمدی ثبت‌شده: ${cleanText(idea.revenueModel, 500)}` : "",
    ...renderIdeaDeepFields(idea),
  ]
    .filter(Boolean)
    .join("\n");
  const profileBlock = buildRadarProfileBlock(profile);
  return [
    { role: "system", content: hardenSystemPrompt(RADAR_SYSTEM) },
    {
      role: "user",
      content: `${profileBlock ? `پروفایل شخصی کاربر:\n${profileBlock}\n\n` : ""}ایدهٔ ثبت‌شدهٔ کاربر:\n${dataBlock || "(فیلدها خالی هستند)"}\nفرضیه‌های درآمدی را در JSON بده.`,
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
