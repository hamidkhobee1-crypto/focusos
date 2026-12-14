/**
 * AI feature helpers for FocusOS — pure data + pure functions, unit-tested.
 *
 * Three structured AI features ride on the same Workers AI model chain:
 *  - ideaAutofill*: fill the whole new-idea form from just a title
 *  - scoreSuggestion*: suggest the 6 weighted criteria scores + reasons
 *  - taskSuggestion*: break a project into small executable tasks
 *
 * All prompts demand STRICT JSON; parseModelJson is the defensive reader
 * (markdown fences, leading prose, truncation garbage) and every output is
 * validated by Zod before it ever reaches the UI.
 */

import { z, type ZodType } from "zod";
import { hardenSystemPrompt, sanitizeUntrustedText } from "@/lib/ai/guard";

export interface LlmMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

/** Curated Persian categories — the idea form category dropdown + autofill target. */
export const IDEA_CATEGORIES = [
  "فروشگاه آنلاین",
  "خدمات آنلاین",
  "آموزش و مهارت",
  "محتوا و رسانه",
  "فناوری و اپلیکیشن",
  "تولید و صنایع دستی",
  "کشاورزی و غذا",
  "سلامت و تندرستی",
  "مالی و سرمایه‌گذاری",
  "گردشگری و بوم‌گردی",
  "سایر",
] as const;

/* ----------------------------- JSON parsing ----------------------------- */

/**
 * Parse the first JSON object out of a raw model reply.
 * Tolerates: ```json fences (closed or unclosed), surrounding Persian prose,
 * trailing garbage, and trailing commas left by truncated generations.
 * Returns null (never throws) so callers can fall back honestly.
 */
export function extractModelJson(raw: string): Record<string, unknown> | null {
  if (!raw) return null;
  let text = raw.trim();
  const closedFence = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (closedFence?.[1]) {
    text = closedFence[1].trim();
  } else {
    // Unclosed fence — the reply was cut mid-output by a token budget.
    const openFence = text.match(/^```(?:json)?\s*/i);
    if (openFence) text = text.slice(openFence[0].length).trim();
  }
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start === -1 || end <= start) return null;
  const slice = text.slice(start, end + 1);
  const candidates = [slice, slice.replace(/,\s*([}\]])/g, "$1")];
  for (const candidate of candidates) {
    try {
      const parsed: unknown = JSON.parse(candidate);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      // try the repaired variant
    }
  }
  return null;
}

/**
 * Extract the first JSON object from a raw model reply and validate it
 * against a Zod schema. Returns null (never throws) so callers can fall back.
 */
export function parseModelJson<T>(raw: string, schema: ZodType<T>): T | null {
  const parsed = extractModelJson(raw);
  if (!parsed) return null;
  const result = schema.safeParse(parsed);
  return result.success ? result.data : null;
}

/**
 * Normalize Persian (۰-۹) and Arabic (٠-٩) digits to ASCII so numeric model
 * output written in Persian digits still passes Zod number schemas.
 */
export function normalizeDigits(value: unknown): unknown {
  if (typeof value !== "string") return value;
  const fa = "۰۱۲۳۴۵۶۷۸۹";
  const ar = "٠١٢٣٤٥٦٧٨٩";
  if (!/[\u06F0-\u06F9\u0660-\u0669]/.test(value)) return value;
  let out = "";
  for (const ch of value) {
    const fi = fa.indexOf(ch);
    const ai = ar.indexOf(ch);
    out += fi >= 0 ? String(fi) : ai >= 0 ? String(ai) : ch;
  }
  return out;
}

/** Preprocess that accepts numbers, Persian-digit strings or plain digit strings. */
export function coerceNumber(value: unknown): unknown {
  const normalized = normalizeDigits(value);
  if (typeof normalized === "number") return normalized;
  if (typeof normalized === "string") {
    const digits = normalized.replace(/[^\d.\-]/g, "").trim();
    // No digits at all → it is not a number; hand the value through unchanged.
    if (!digits || digits === "-" || digits === ".") return normalized;
    const n = Number(digits);
    return Number.isFinite(n) ? n : normalized;
  }
  return normalized;
}

/** Snap any number to the slider grid: integer multiple of 5 inside 0..100. */
export function snapTo5(value: number): number {
  if (!Number.isFinite(value)) return 0;
  const snapped = Math.round(value / 5) * 5;
  return Math.min(100, Math.max(0, snapped));
}

/**
 * Decision #31 — script hygiene for Persian AI output. The served model
 * occasionally leaks a single foreign glyph into Persian prose (observed live
 * on production: «缺 فعالیت» inside an insight summary). CJK/kana/hangul/
 * fullwidth characters never belong in Persian product copy — strip them
 * while keeping Latin terms, digits, ZWNJ and punctuation intact.
 * Pure + unit-tested.
 */
const FOREIGN_SCRIPT_RE =
  /[\u1100-\u11FF\u3000-\u303F\u3040-\u30FF\u3100-\u312F\u3400-\u4DBF\u4E00-\u9FFF\uAC00-\uD7AF\uF900-\uFAFF\uFF00-\uFFEF]/g;

export function stripForeignScript(text: string): string {
  return text
    .replace(FOREIGN_SCRIPT_RE, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

/* --------------------------- idea form autofill --------------------------- */

export const ideaAutofillInputSchema = z.object({
  title: z.string().trim().min(3).max(200),
  description: z.string().trim().max(1000).optional().default(""),
});

export type IdeaAutofillInput = z.infer<typeof ideaAutofillInputSchema>;

export const ideaAutofillSchema = z.object({
  description: z.string().min(10).max(600),
  problem: z.string().min(10).max(600),
  targetCustomer: z.string().min(5).max(400),
  revenueModel: z.string().min(5).max(400),
  capitalNotes: z.string().min(3).max(300),
  difficultyNotes: z.string().min(3).max(300),
  riskNotes: z.string().min(3).max(300),
  category: z.string().min(2).max(60),
  // min(1): the model occasionally emits one label; normalizeAutofill pads to >= 2.
  tags: z.array(z.string().min(2).max(30)).min(1).max(8),
  // Wave 57 — the deep profile drafts. Optional: a model that cannot draft
  // them must not fail the whole suggestion; the normalizer clamps counts.
  features: z
    .array(z.object({ title: z.string().max(80), detail: z.string().max(300) }))
    .max(6)
    .optional()
    .default([]),
  revenuePaths: z
    .array(
      z.object({
        model: z.string().max(80),
        pricing: z.string().max(150).optional().default(""),
        notes: z.string().max(300).optional().default(""),
      })
    )
    .max(6)
    .optional()
    .default([]),
  competitors: z
    .array(
      z.object({
        name: z.string().max(80),
        url: z.string().max(300).optional().default(""),
        capabilities: z.string().max(300).optional().default(""),
        pros: z.string().max(300).optional().default(""),
        cons: z.string().max(300).optional().default(""),
      })
    )
    .max(6)
    .optional()
    .default([]),
  // Wave 67 — the comprehensive registration profile. All optional: a model
  // that cannot draft them must not fail the whole suggestion; the
  // normalizer clamps counts and drops empty-keyed rows.
  strengths: z
    .array(z.object({ point: z.string().max(80), why: z.string().max(300).optional().default("") }))
    .max(6)
    .optional()
    .default([]),
  weaknesses: z
    .array(z.object({ point: z.string().max(80), fix: z.string().max(300).optional().default("") }))
    .max(6)
    .optional()
    .default([]),
  productionSteps: z
    .array(z.object({ stage: z.string().max(80), detail: z.string().max(300).optional().default("") }))
    .max(6)
    .optional()
    .default([]),
  advertisingChannels: z
    .array(
      z.object({
        channel: z.string().max(80),
        tactic: z.string().max(300).optional().default(""),
        notes: z.string().max(300).optional().default(""),
      })
    )
    .max(6)
    .optional()
    .default([]),
  acquisitionChannels: z
    .array(
      z.object({
        channel: z.string().max(80),
        approach: z.string().max(300).optional().default(""),
        notes: z.string().max(300).optional().default(""),
      })
    )
    .max(6)
    .optional()
    .default([]),
});

export type IdeaAutofill = z.infer<typeof ideaAutofillSchema>;

/* ------------------- wave 57 deep-profile normalization ------------------- */

/** Hard caps for the AI-drafted deep profile (the form allows 8 by hand). */
export const DEEP_PROFILE_AI_MAX = {
  features: 4,
  revenuePaths: 3,
  competitors: 3,
  strengths: 3,
  weaknesses: 3,
  productionSteps: 4,
  advertisingChannels: 3,
  acquisitionChannels: 3,
} as const;

export interface NormalizedDeepProfile {
  features: Array<{ title: string; detail: string }>;
  revenuePaths: Array<{ model: string; pricing: string; notes: string }>;
  competitors: Array<{ name: string; url: string; capabilities: string; pros: string; cons: string }>;
  strengths: Array<{ point: string; why: string }>;
  weaknesses: Array<{ point: string; fix: string }>;
  productionSteps: Array<{ stage: string; detail: string }>;
  advertisingChannels: Array<{ channel: string; tactic: string; notes: string }>;
  acquisitionChannels: Array<{ channel: string; approach: string; notes: string }>;
}

function cleanAiText(v: string | undefined, max: number): string {
  return stripForeignScript((v ?? "").trim()).slice(0, max);
}

/**
 * Clamp the AI-drafted deep profile into the honest, capped shape:
 *  - entries with an empty key (title/model/name) are dropped, never padded;
 *  - every string is script-hygiene cleaned (decision #31) and length-clamped;
 *  - a model-claimed competitor URL is dropped unless it is a plausible
 *    http(s) link — an AI-invented citation must never survive normalization.
 */
export function normalizeDeepProfileArrays(raw: {
  features?: Array<{ title: string; detail?: string }>;
  revenuePaths?: Array<{ model: string; pricing?: string; notes?: string }>;
  competitors?: Array<{ name: string; url?: string; capabilities?: string; pros?: string; cons?: string }>;
  strengths?: Array<{ point: string; why?: string }>;
  weaknesses?: Array<{ point: string; fix?: string }>;
  productionSteps?: Array<{ stage: string; detail?: string }>;
  advertisingChannels?: Array<{ channel: string; tactic?: string; notes?: string }>;
  acquisitionChannels?: Array<{ channel: string; approach?: string; notes?: string }>;
}): NormalizedDeepProfile {
  const features = (raw.features ?? [])
    .map((f) => ({ title: cleanAiText(f.title, 120), detail: cleanAiText(f.detail, 600) }))
    .filter((f) => f.title.length > 0)
    .slice(0, DEEP_PROFILE_AI_MAX.features);
  const revenuePaths = (raw.revenuePaths ?? [])
    .map((p) => ({
      model: cleanAiText(p.model, 120),
      pricing: cleanAiText(p.pricing, 200),
      notes: cleanAiText(p.notes, 600),
    }))
    .filter((p) => p.model.length > 0)
    .slice(0, DEEP_PROFILE_AI_MAX.revenuePaths);
  const competitors = (raw.competitors ?? [])
    .map((c) => ({
      name: cleanAiText(c.name, 120),
      // No invented citations: an implausible URL degrades to "" honestly.
      url: /^https?:\/\//.test((c.url ?? "").trim()) ? cleanAiText(c.url, 500) : "",
      capabilities: cleanAiText(c.capabilities, 600),
      pros: cleanAiText(c.pros, 600),
      cons: cleanAiText(c.cons, 600),
    }))
    .filter((c) => c.name.length > 0)
    .slice(0, DEEP_PROFILE_AI_MAX.competitors);
  // Wave 67 — the comprehensive profile families, same honest clamp:
  // empty-keyed rows are dropped, strings cleaned and length-clamped.
  const strengths = (raw.strengths ?? [])
    .map((s) => ({ point: cleanAiText(s.point, 120), why: cleanAiText(s.why, 600) }))
    .filter((s) => s.point.length > 0)
    .slice(0, DEEP_PROFILE_AI_MAX.strengths);
  const weaknesses = (raw.weaknesses ?? [])
    .map((w) => ({ point: cleanAiText(w.point, 120), fix: cleanAiText(w.fix, 600) }))
    .filter((w) => w.point.length > 0)
    .slice(0, DEEP_PROFILE_AI_MAX.weaknesses);
  const productionSteps = (raw.productionSteps ?? [])
    .map((p) => ({ stage: cleanAiText(p.stage, 120), detail: cleanAiText(p.detail, 600) }))
    .filter((p) => p.stage.length > 0)
    .slice(0, DEEP_PROFILE_AI_MAX.productionSteps);
  const advertisingChannels = (raw.advertisingChannels ?? [])
    .map((a) => ({
      channel: cleanAiText(a.channel, 120),
      tactic: cleanAiText(a.tactic, 600),
      notes: cleanAiText(a.notes, 600),
    }))
    .filter((a) => a.channel.length > 0)
    .slice(0, DEEP_PROFILE_AI_MAX.advertisingChannels);
  const acquisitionChannels = (raw.acquisitionChannels ?? [])
    .map((a) => ({
      channel: cleanAiText(a.channel, 120),
      approach: cleanAiText(a.approach, 600),
      notes: cleanAiText(a.notes, 600),
    }))
    .filter((a) => a.channel.length > 0)
    .slice(0, DEEP_PROFILE_AI_MAX.acquisitionChannels);
  return {
    features,
    revenuePaths,
    competitors,
    strengths,
    weaknesses,
    productionSteps,
    advertisingChannels,
    acquisitionChannels,
  };
}

/**
 * Make an LLM autofill safe for the form: map unknown categories onto the
 * curated list ("سایر" as the catch-all), guarantee at least two tags and
 * clamp the deep-profile arrays to their honest caps.
 */
export function normalizeAutofill(raw: IdeaAutofill): IdeaAutofill & NormalizedDeepProfile {
  const inList = (IDEA_CATEGORIES as readonly string[]).includes(raw.category);
  const tags = [...raw.tags];
  if (tags.length === 0) tags.push("ایده نو", "کسب‌وکار");
  else if (tags.length === 1) tags.push("ایده نو");
  return {
    ...raw,
    ...normalizeDeepProfileArrays(raw),
    category: inList ? raw.category : "سایر",
    tags: tags.slice(0, 6),
  };
}

const AUTOFILL_SYSTEM = `تو دستیار تکمیل فرم ایده در برنامه‌ی FocusOS هستی. با یک عنوان ایده (و گاهی یک توضیح کوتاه از کاربر)، همه‌ی فیلدهای خواسته‌شده را به فارسی ساده پر می‌کنی.

قواعد:
- خروجی فقط یک JSON معتبر باشد؛ هیچ متن اضافه‌ای ننویس و از \`\`\` استفاده نکن.
- ساختار JSON دقیقاً این باشد: {"description":"...","problem":"...","targetCustomer":"...","revenueModel":"...","capitalNotes":"...","difficultyNotes":"...","riskNotes":"...","category":"...","tags":["..."],"features":[{"title":"...","detail":"..."}],"revenuePaths":[{"model":"...","pricing":"...","notes":"..."}],"competitors":[{"name":"...","url":"","capabilities":"...","pros":"...","cons":"..."}],"strengths":[{"point":"...","why":"..."}],"weaknesses":[{"point":"...","fix":"..."}],"productionSteps":[{"stage":"...","detail":"..."}],"advertisingChannels":[{"channel":"...","tactic":"...","notes":"..."}],"acquisitionChannels":[{"channel":"...","approach":"...","notes":"..."}]}
- همه‌ی متن‌ها فارسی، مشخص و عملی باشند (۱ تا ۳ جمله)؛ کلی‌گویی و جمله‌های بازشده ممنوع.
- problem: چه درد واقعی‌ای را حل می‌کند و برای کی دردآور است.
- targetCustomer: گروه مشخص مشتری با سن/موقعیت (مثلاً «خانم‌های ۲۵ تا ۴۵ سال اهل استایل در شهرهای بزرگ»).
- revenueModel: پول از کجا می‌آید (فروش مستقیم، اشتراک، کمیسیون، تبلیغات و...) در یک تا دو جمله.
- features: ۲ تا ۴ امکان مشخصِ محصول/خدمت؛ هر مورد یک عنوان کوتاه + یک جمله توضیح واقعی.
- revenuePaths: ۱ تا ۳ راه درآمدی جدا از هم؛ pricing مدل قیمت‌گذاری یا عدد تقریبی به تومان و notes شرط واقعی‌شدن آن درآمد.
- competitors: ۱ تا ۳ رقیب یا جایگزینِ فعلیِ مشتری؛ capabilities امکانات اصلی آن، pros مزیت‌ها و cons ضعف‌هایش. نام برند جعلی ممنوع است: اگر نام رقیب واقعی مطمئن نیستی، نوعِ جایگزین فعلی را بنویس (مثلاً «فروشگاه‌های حضوری کیف») و url را خالی بگذار؛ url فقط وقتی پر شود که نشانی واقعی و مطمئن است. این‌ها حدسِ اولیه برای تحقیق کاربرند.
- strengths: ۱ تا ۳ پارامتر مثبتِ واقعی این ایده؛ هر مورد یک نقطهٔ کوتاه + چرایی اثرگذارش (نه تعریف کلی).
- weaknesses: ۱ تا ۳ عیب صادقانه؛ هر عیب با مسیر رفع یا تقویت آن در فیلد fix — عیب بدون راهِ رفع ننویس.
- productionSteps: ۲ تا ۴ مرحلهٔ ساختار احتمالی وارد تولید تا تحویل به مشتری؛ هر مرحله کوتاه و مشخص (مثلاً نمونه‌سازی، تأمین مواد، بسته‌بندی).
- advertisingChannels: ۱ تا ۳ راه تبلیغات واقع‌بینانه برای همین ایده؛ tactic تاکتیک مشخص و notes شرط جواب دادن یا هزینهٔ تقریبی.
- acquisitionChannels: ۱ تا ۳ راه مشتری‌گیری احتمالی؛ approach روش دقیق گرفتن مشتری اول (مثلاً پیش‌فروش به ۲۰ دنبال‌کنندهٔ اینستاگرام).
- capitalNotes: برای شروع چقدر سرمایه لازم است (عدد تقریبی به تومان).
- difficultyNotes: سخت‌ترین بخش اجرا چیست.
- riskNotes: مهم‌ترین ریسک‌ها (حداکثر ۳ مورد).
- category باید دقیقاً یکی از این‌ها باشد: ${IDEA_CATEGORIES.join("، ")}.
- tags: ۳ تا ۵ برچسب کوتاه فارسی بدون «#».
- اگر اطلاعات کمی داری، حدسِ معقول و محافظه‌کارانه بنویس؛ هیچ فیلدی را خالی یا با علامت سؤال پر نکن.`;

export function buildIdeaAutofillMessages(
  title: string,
  description: string
): LlmMessage[] {
  // User text is DATA: sanitize before it touches the prompt (injection guard).
  const safeTitle = sanitizeUntrustedText(title, 200).text;
  const safeDesc = sanitizeUntrustedText(description, 1000).text;
  const user = [
    `عنوان ایده: «${safeTitle}»`,
    safeDesc.trim() ? `توضیح کاربر: ${safeDesc.trim()}` : "کاربر توضیحی نداده است.",
    "فیلدها را در JSON پر کن.",
  ].join("\n");
  return [
    { role: "system", content: hardenSystemPrompt(AUTOFILL_SYSTEM) },
    { role: "user", content: user },
  ];
}

/* ------------------- wave 57 deep-profile rendering ------------------- */

type DeepEntry = Record<string, string>;

function parseDeepEntries(raw: string | null | undefined): DeepEntry[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter(
          (e): e is DeepEntry =>
            !!e &&
            typeof e === "object" &&
            !Array.isArray(e) &&
            Object.values(e).every((v) => typeof v === "string")
        )
      : [];
  } catch {
    return [];
  }
}

function renderEntries(entries: DeepEntry[], fields: string[], cap: number): string {
  return entries
    .slice(0, cap)
    .map((e) =>
      fields
        .map((f) => (e[f] ?? "").trim())
        .filter(Boolean)
        .join(" — ")
    )
    .filter((s) => s.length > 0)
    .join(" | ")
    .slice(0, 1200);
}

/**
 * Render the stored deep-profile JSON columns into compact Persian text for
 * the score-suggestion prompt. Empty columns render as "" — the prompt line
 * is omitted entirely, never replaced by a guess. Wave 67 adds the five
 * comprehensive families (strengths / weaknesses with fix paths / production
 * steps / advertising / acquisition).
 */
export function renderDeepProfileText(raw: {
  features: string;
  competitors: string;
  revenuePaths: string;
  strengths?: string;
  weaknesses?: string;
  productionSteps?: string;
  advertisingChannels?: string;
  acquisitionChannels?: string;
}): {
  features: string;
  competitors: string;
  revenuePaths: string;
  strengths: string;
  weaknesses: string;
  productionSteps: string;
  advertisingChannels: string;
  acquisitionChannels: string;
} {
  return {
    features: renderEntries(parseDeepEntries(raw.features), ["title", "detail"], 8),
    competitors: renderEntries(parseDeepEntries(raw.competitors), ["name", "capabilities", "pros", "cons"], 8),
    revenuePaths: renderEntries(parseDeepEntries(raw.revenuePaths), ["model", "pricing", "notes"], 8),
    strengths: renderEntries(parseDeepEntries(raw.strengths), ["point", "why"], 8),
    weaknesses: renderEntries(parseDeepEntries(raw.weaknesses), ["point", "fix"], 8),
    productionSteps: renderEntries(parseDeepEntries(raw.productionSteps), ["stage", "detail"], 8),
    advertisingChannels: renderEntries(parseDeepEntries(raw.advertisingChannels), ["channel", "tactic", "notes"], 8),
    acquisitionChannels: renderEntries(parseDeepEntries(raw.acquisitionChannels), ["channel", "approach", "notes"], 8),
  };
}

/* --------------------------- score suggestion --------------------------- */

const scoreItem = z.object({
  score: z.preprocess(coerceNumber, z.number()),
  reason: z.string().min(4).max(220),
});

/** The 8 review text fields the score suggestion now drafts (decision #24). */
export type ScoreTextKey =
  | "strengths"
  | "weaknesses"
  | "costEstimate"
  | "timeEstimate"
  | "assumptions"
  | "missingInfo"
  | "risks"
  | "nextResearchAction";

export const SCORE_TEXT_KEYS = [
  "strengths",
  "weaknesses",
  "costEstimate",
  "timeEstimate",
  "assumptions",
  "missingInfo",
  "risks",
  "nextResearchAction",
] as const satisfies readonly ScoreTextKey[];

/** Hard caps per field — they mirror the DB column limits (validation/schemas). */
const SCORE_TEXT_MAX = {
  strengths: 2000,
  weaknesses: 2000,
  costEstimate: 500,
  timeEstimate: 500,
  assumptions: 2000,
  missingInfo: 2000,
  risks: 2000,
  nextResearchAction: 1000,
} as const satisfies Record<ScoreTextKey, number>;

const SCORE_KEYS = [
  "revenue",
  "problemIntensity",
  "technicalFeasibility",
  "lowCapital",
  "automation",
  "customerReach",
  "testSpeed",
  "competitiveEdge",
] as const;

export type CriterionKeyAi = (typeof SCORE_KEYS)[number];

export const scoreSuggestionSchema = z.object({
  revenue: scoreItem,
  problemIntensity: scoreItem,
  technicalFeasibility: scoreItem,
  lowCapital: scoreItem,
  automation: scoreItem,
  customerReach: scoreItem,
  testSpeed: scoreItem,
  competitiveEdge: scoreItem,
  rationale: z.string().min(10).max(800),
  // Full analytical profile (decision #24): the model must also draft the 8
  // review fields so the whole form gets filled in one pass. Optional in the
  // schema (a missing field must not reject the whole suggestion) and WITHOUT
  // a hard max at the gate — an over-long field is clamped by the normalizer
  // instead of failing the entire suggestion and burning a retry.
  strengths: z.string().nullish(),
  weaknesses: z.string().nullish(),
  costEstimate: z.string().nullish(),
  timeEstimate: z.string().nullish(),
  assumptions: z.string().nullish(),
  missingInfo: z.string().nullish(),
  risks: z.string().nullish(),
  nextResearchAction: z.string().nullish(),
});

export type ScoreSuggestion = z.infer<typeof scoreSuggestionSchema>;

/** A suggestion whose 8 text fields are guaranteed plain trimmed strings. */
export type NormalizedScoreSuggestion = Omit<ScoreSuggestion, ScoreTextKey> &
  Record<ScoreTextKey, string>;

/** Snap every suggested score onto the 0..100 step-5 slider grid. */
export function normalizeScoreSuggestion(raw: ScoreSuggestion): NormalizedScoreSuggestion {
  const out = { ...raw } as NormalizedScoreSuggestion;
  for (const key of SCORE_KEYS) {
    out[key] = { score: snapTo5(raw[key].score), reason: stripForeignScript(raw[key].reason) };
  }
  out.rationale = stripForeignScript(out.rationale);
  for (const key of SCORE_TEXT_KEYS) {
    out[key] = stripForeignScript((raw[key] ?? "").trim()).slice(0, SCORE_TEXT_MAX[key]);
  }
  return out;
}

const SCORE_SYSTEM = `تو مشاور امتیازدهی ایده در FocusOS هستی. برای ایده‌ی داده‌شده، علاوه بر ۸ امتیاز معیار، «پروفایل تحلیلی کامل» ایده را هم پیش‌نویس می‌کنی تا کاربر همه‌ی فیلدهای فرم را یک‌جا آماده داشته باشد و فقط ویرایش کند. امتیازها شفاف‌اند و کاربر نهایی آن‌ها را می‌بیند و می‌تواند تغییر دهد.

معیارها (۰ = ضعیف تا ۱۰۰ = عالی؛ در همه، «بالاتر = شرایط بهتر»):
- revenue (پتانسیل درآمد): احتمال و اندازه‌ی درآمد واقعی.
- problemIntensity (شدت مسئله): دردی که حل می‌کند چقدر مزاحم و پرهزینه است.
- technicalFeasibility (اجرای فنی): واقع‌بینانه بودن اجرا با مهارت‌های معمول.
- lowCapital (سرمایه‌ی کم): سرمایه‌ی کمتر = امتیاز بالاتر.
- automation (خودکارسازی): سهم کار قابل خودکارسازی.
- customerReach (دسترسی به مشتری): آسانی رسیدن به اولین مشتری.
- testSpeed (سرعت آزمون): زودتر توانستن ایده را در دنیای واقعی آزمود.
- competitiveEdge (مزیت رقابتی): تمایز و دفاع‌پذیری؛ «نبود رقیبِ فعلی» به‌تنهایی امتیاز بالا نمی‌آورد اگر کپی‌کردن آن برای دیگری آسان است.

قواعد کیفی (شکستن آن‌ها یعنی خروجی حرفه‌ای نیست):
- همه‌ی فیلدهای متنی را با جمله‌ی کامل فارسی بنویس؛ فهرستِ چند کلمه‌ی جدا‌شده با ویرگول و تکه‌های تله‌گرافیک ممنوع است.
- هیچ جمله‌ای را عیناً از ورودی کاربر کپی نکن؛ قضاوت تحلیلی خودت را بنویس.
- هر reason باید منطقِ همان عدد را بگوید: چه عاملی این عدد را بالا یا پایین آورده، نه توصیف دوباره‌ی ایده.

قواعد خروجی:
- خروجی فقط JSON معتبر، بدون \`\`\` و بدون متن اضافه، دقیقاً این ساختار:
{"revenue":{"score":75,"reason":"..."},"problemIntensity":{"score":70,"reason":"..."},"technicalFeasibility":{"score":80,"reason":"..."},"lowCapital":{"score":85,"reason":"..."},"automation":{"score":45,"reason":"..."},"customerReach":{"score":60,"reason":"..."},"testSpeed":{"score":70,"reason":"..."},"competitiveEdge":{"score":40,"reason":"..."},"rationale":"...","strengths":"...","weaknesses":"...","costEstimate":"...","timeEstimate":"...","assumptions":"...","missingInfo":"...","risks":"...","nextResearchAction":"..."}
- score عددی مضرب ۵ بین ۰ تا ۱۰۰.
- reason یک جمله‌ی فارسی کوتاه و مشخص (حداکثر ~۱۵ کلمه) که چرا این عدد.
- rationale دو تا سه جمله فارسی: جمع‌بندی + اگر اطلاعاتی کم است، صریح بگو قبل از تصمیم چه چیزی را تحقیق کند.
- strengths: دو مزیت واقعی و مشخص، هر کدام یک جمله‌ی کامل با چرایی و اثرش (نه کلی‌گویی مثل «تقاضای بالا»).
- weaknesses: دو نقطه‌ضعف صادقانه و واقع‌بینانه، هر کدام یک جمله‌ی کامل با پیامدش.
- costEstimate: برآورد هزینه‌ی شروع با عدد تقریبی به تومان و نامِ بزرگ‌ترین قلم هزینه (مثلاً «حدود ۱۵ میلیون تومان که ۱۰ میلیونش مواد اولیه است»).
- timeEstimate: برآورد زمان تا اولین نتیجه‌ی ملموس (مثلاً «۴ تا ۶ هفته تا اولین فروش»).
- assumptions: تا سه فرض اثبات‌نشده که امتیازها به آن‌ها وابسته‌اند؛ هر فرض نامِ معیارِ وابسته را هم بگوید (مثلاً «دسترسی به مشتری فرض می‌کند اینستاگرام کانال جذب است»).
- missingInfo: چیزهایی که معلوم نیست و کجا می‌شود فهمید (منبع یا روش).
- risks: تا سه ریسک، هر کدام با پیامد و یک راه کاهش کوتاه.
- nextResearchAction: دقیقاً یک اقدام تحقیقی کوچک برای هفته‌ی آینده با الگوی «فعل + تعداد/گروه مشخص + روش + معیار قابل‌اندازه‌گیری» (مثلاً «با ۱۰ دوچرخه‌سوار گروه هدف مصاحبه‌ی ۱۰ دقیقه‌ای انجام بده و نرخ علاقه به اشتراک ماهانه را ثبت کن»).
- همه‌ی متن‌های متنی فارسی، مشخص و حداکثر ~۲ جمله؛ هیچ فیلدی را خالی یا با علامت سؤال پر نکن.
- اگر ایده اطلاعات کمی دارد، فیلدها را با حدسِ معقول و محافظه‌کارانه پر کن و در missingInfo صریح بنویس چه چیزی معلوم نیست.
- تحلیل تو مدرک بازار نیست؛ فقط پیشنهاد قابل ویرایش است.`;

export interface ScoreSuggestionIdeaInput {
  title: string;
  description: string;
  problem: string;
  targetCustomer: string;
  revenueModel: string;
  capitalNotes: string;
  difficultyNotes: string;
  riskNotes: string;
  // Wave 57 — the deep profile as pre-rendered text (caller serializes the
  // stored JSON arrays); empty string means "not filled", never a guess.
  // Wave 67 — the five comprehensive families ride the same contract.
  features: string;
  competitors: string;
  revenuePaths: string;
  strengths?: string;
  weaknesses?: string;
  productionSteps?: string;
  advertisingChannels?: string;
  acquisitionChannels?: string;
  category: string;
}

export function buildScoreSuggestionMessages(
  idea: ScoreSuggestionIdeaInput
): LlmMessage[] {
  const clean = (v: string, max = 2000) => sanitizeUntrustedText(v, max).text;
  const lines = [
    `عنوان: ${clean(idea.title, 200)}`,
    `دسته‌بندی: ${idea.category ? clean(idea.category, 60) : "نامشخص"}`,
    idea.description ? `توضیح: ${clean(idea.description)}` : "",
    idea.problem ? `مسئله: ${clean(idea.problem)}` : "",
    idea.targetCustomer ? `مشتری هدف: ${clean(idea.targetCustomer, 400)}` : "",
    idea.revenueModel ? `مدل درآمد: ${clean(idea.revenueModel, 400)}` : "",
    idea.features ? `امکانات ایده: ${clean(idea.features)}` : "",
    idea.competitors ? `تحلیل رقبا (امکانات/مزایا/معایب): ${clean(idea.competitors)}` : "",
    idea.revenuePaths ? `راه‌های درآمدی: ${clean(idea.revenuePaths)}` : "",
    idea.strengths ? `مزیت‌های ثبت‌شدهٔ ایده: ${clean(idea.strengths)}` : "",
    idea.weaknesses ? `معایب ثبت‌شدهٔ ایده (با راه رفع): ${clean(idea.weaknesses)}` : "",
    idea.productionSteps ? `ساختار تولید ثبت‌شده: ${clean(idea.productionSteps)}` : "",
    idea.advertisingChannels ? `راه‌های تبلیغات ثبت‌شده: ${clean(idea.advertisingChannels)}` : "",
    idea.acquisitionChannels ? `راه‌های مشتری‌گیری ثبت‌شده: ${clean(idea.acquisitionChannels)}` : "",
    idea.capitalNotes ? `سرمایه: ${clean(idea.capitalNotes, 300)}` : "",
    idea.difficultyNotes ? `دشواری: ${clean(idea.difficultyNotes, 300)}` : "",
    idea.riskNotes ? `ریسک: ${clean(idea.riskNotes)}` : "",
  ].filter(Boolean);
  return [
    { role: "system", content: hardenSystemPrompt(SCORE_SYSTEM) },
    { role: "user", content: `${lines.join("\n")}\nامتیاز پیشنهادی را در JSON بده.` },
  ];
}

/* --------------------------- task suggestion --------------------------- */

export const taskSuggestionSchema = z.object({
  tasks: z
    .array(
      z.object({
        title: z.string().min(4).max(80),
        estimatedMinutes: z.preprocess(coerceNumber, z.number()).transform((n) => Math.round(n)),
        priority: z.enum(["LOW", "MEDIUM", "HIGH", "CRITICAL"]),
      })
    )
    .min(2)
    .max(6),
  note: z.string().max(300).optional().default(""),
});

export type TaskSuggestions = z.infer<typeof taskSuggestionSchema>;

const TASK_SYSTEM = `تو دستیار شکستن پروژه به وظایف در FocusOS هستی. برای پروژه‌ی داده‌شده، چند وظیفه‌ی کوچکِ قابل‌انجام پیشنهاد می‌دهی.

قواعد:
- خروجی فقط JSON معتبر، بدون \`\`\` و متن اضافه، دقیقاً این ساختار:
{"tasks":[{"title":"...","estimatedMinutes":45,"priority":"HIGH"}],"note":"..."}
- ۳ تا ۵ وظیفه. هر وظیفه در یک جلسه‌ی ۱۵ تا ۱۲۰ دقیقه‌ای تمام شود.
- عنوان فارسی، روشن و کاری؛ ترجیحاً با فعل شروع شود (مثلاً «تماس با ۳ صنعتگر تأمین‌کننده»).
- priority یکی از LOW/MEDIUM/HIGH/CRITICAL بر اساس اهمیت و ترتیب.
- estimatedMinutes عدد صحیح ۱۵ تا ۱۲۰.
- وظیفه‌ای که در فهرست «وظایف موجود» هست را تکرار نکن.
- note یک جمله‌ی فارسی کوتاه: با کدام وظیفه شروع کند و چرا.`;

export interface TaskSuggestionProjectInput {
  title: string;
  description: string;
  targetMetric: string;
  existingTasks: string[];
}

export function buildTaskSuggestionMessages(
  project: TaskSuggestionProjectInput
): LlmMessage[] {
  const clean = (v: string, max = 2000) => sanitizeUntrustedText(v, max).text;
  const lines = [
    `پروژه: ${clean(project.title, 200)}`,
    project.description ? `توضیح: ${clean(project.description)}` : "",
    project.targetMetric ? `شاخص هدف: ${clean(project.targetMetric, 300)}` : "",
    project.existingTasks.length > 0
      ? `وظایف موجود (تکرار نکن): ${project.existingTasks.map((t) => clean(t, 200)).join(" | ")}`
      : "هنوز وظیفه‌ای ندارد.",
    "وظایف پیشنهادی را در JSON بده.",
  ].filter(Boolean);
  return [
    { role: "system", content: hardenSystemPrompt(TASK_SYSTEM) },
    { role: "user", content: lines.join("\n") },
  ];
}

/* --------------------------- smart idea intake --------------------------- */

/**
 * Smart Intake: the user writes ONE natural sentence; the model extracts the
 * idea profile. Everything it returns is an unconfirmed suggestion — the UI
 * must show it for review before anything is saved. Fields the sentence does
 * not support go to `unknowns`, and `questions` contains ONLY the questions
 * whose answer would change the analysis (never a fixed questionnaire).
 */
export const ideaIntakeSchema = z.object({
  title: z.string().min(3).max(200),
  description: z.string().min(10).max(600),
  problem: z.string().min(5).max(600),
  targetCustomer: z.string().min(3).max(400),
  revenueModel: z.string().min(3).max(400),
  capitalNotes: z.string().min(2).max(300),
  difficultyNotes: z.string().min(2).max(300),
  riskNotes: z.string().min(2).max(300),
  category: z.string().min(2).max(60),
  tags: z.array(z.string().min(2).max(30)).min(1).max(8),
  // Wave 57 — deep-profile drafts. Optional + clamped downstream: a sentence
  // that says nothing about competitors yields an empty array, never a guess.
  features: z
    .array(z.object({ title: z.string().max(80), detail: z.string().max(300) }))
    .max(6)
    .optional()
    .default([]),
  revenuePaths: z
    .array(
      z.object({
        model: z.string().max(80),
        pricing: z.string().max(150).optional().default(""),
        notes: z.string().max(300).optional().default(""),
      })
    )
    .max(6)
    .optional()
    .default([]),
  competitors: z
    .array(
      z.object({
        name: z.string().max(80),
        url: z.string().max(300).optional().default(""),
        capabilities: z.string().max(300).optional().default(""),
        pros: z.string().max(300).optional().default(""),
        cons: z.string().max(300).optional().default(""),
      })
    )
    .max(6)
    .optional()
    .default([]),
  // Wave 67 — comprehensive-profile drafts, same optional honesty: a sentence
  // that says nothing about advertising yields an empty array, never a guess.
  strengths: z
    .array(z.object({ point: z.string().max(80), why: z.string().max(300).optional().default("") }))
    .max(6)
    .optional()
    .default([]),
  weaknesses: z
    .array(z.object({ point: z.string().max(80), fix: z.string().max(300).optional().default("") }))
    .max(6)
    .optional()
    .default([]),
  productionSteps: z
    .array(z.object({ stage: z.string().max(80), detail: z.string().max(300).optional().default("") }))
    .max(6)
    .optional()
    .default([]),
  advertisingChannels: z
    .array(
      z.object({
        channel: z.string().max(80),
        tactic: z.string().max(300).optional().default(""),
        notes: z.string().max(300).optional().default(""),
      })
    )
    .max(6)
    .optional()
    .default([]),
  acquisitionChannels: z
    .array(
      z.object({
        channel: z.string().max(80),
        approach: z.string().max(300).optional().default(""),
        notes: z.string().max(300).optional().default(""),
      })
    )
    .max(6)
    .optional()
    .default([]),
  /** Fields that could NOT be extracted from the sentence — honest gaps. */
  unknowns: z
    .array(
      z.enum([
        "problem",
        "targetCustomer",
        "revenueModel",
        "capital",
        "risk",
        "difficulty",
        "features",
        "competitors",
        "revenuePaths",
        "strengths",
        "weaknesses",
        "production",
        "advertising",
        "acquisition",
      ])
    )
    .max(14),
  /** Only the questions whose answers materially change the analysis. */
  questions: z.array(z.string().min(5).max(200)).max(3),
  /** Self-reported extraction confidence 0..100 (advisory, shown to user). */
  confidence: z.preprocess(coerceNumber, z.number()),
});

export type IdeaIntake = z.infer<typeof ideaIntakeSchema>;

/**
 * Make intake output safe: map unknown categories onto the curated list and
 * clamp confidence into 0..100.
 */
export function normalizeIdeaIntake(raw: IdeaIntake): IdeaIntake & NormalizedDeepProfile {
  const inList = (IDEA_CATEGORIES as readonly string[]).includes(raw.category);
  const tags = [...raw.tags];
  if (tags.length === 0) tags.push("ایده نو", "کسب‌وکار");
  else if (tags.length === 1) tags.push("ایده نو");
  return {
    ...raw,
    ...normalizeDeepProfileArrays(raw),
    category: inList ? raw.category : "سایر",
    tags: tags.slice(0, 6),
    confidence: Math.min(100, Math.max(0, Math.round(raw.confidence))),
  };
}

const INTAKE_SYSTEM = `تو موتور پذیرش هوشمند ایده در FocusOS هستی. کاربر فقط یک جمله‌ی فارسی طبیعی می‌نویسد؛ تو از همان جمله پروفایل ایده را استخراج می‌کنی.

قواعد:
- خروجی فقط JSON معتبر، بدون \`\`\` و متن اضافه، دقیقاً این ساختار:
{"title":"...","description":"...","problem":"...","targetCustomer":"...","revenueModel":"...","capitalNotes":"...","difficultyNotes":"...","riskNotes":"...","category":"...","tags":["..."],"features":[{"title":"...","detail":"..."}],"revenuePaths":[{"model":"...","pricing":"...","notes":"..."}],"competitors":[{"name":"...","url":"","capabilities":"...","pros":"...","cons":"..."}],"strengths":[{"point":"...","why":"..."}],"weaknesses":[{"point":"...","fix":"..."}],"productionSteps":[{"stage":"...","detail":"..."}],"advertisingChannels":[{"channel":"...","tactic":"...","notes":"..."}],"acquisitionChannels":[{"channel":"...","approach":"...","notes":"..."}],"unknowns":["..."],"questions":["..."],"confidence":60}
- title کوتاه و قابل تشخیص (حداکثر ~۸ کلمه)؛ اگر کاربر خودش عنوان گفته همان را به‌کار ببر.
- همه‌ی متن‌ها فارسی، مشخص و عملی؛ فقط چیزهایی که از جمله‌ی کاربر قابل استنباط است را بنویس، نه حدس‌های نمایشی.
- features/revenuePaths/competitors/strengths/weaknesses/productionSteps/advertisingChannels/acquisitionChannels: فقط اگر از جمله‌ی کاربر معلوم بود پر کن؛ وگرنه آرایهٔ خالی بده و همان فیلد را در unknowns بگذار. در competitors نام برند جعلی ممنوع است — جایگزین فعلی را بنویس و url را خالی بگذار. در weaknesses هر عیب باید با راهِ رفعش (fix) ثبت شود.
- unknowns: فیلدهایی که از جمله معلوم نشدند؛ فقط می‌توانی از این‌ها را بگذاری: "problem","targetCustomer","revenueModel","capital","risk","difficulty","features","competitors","revenuePaths","strengths","weaknesses","production","advertising","acquisition".
- questions: حداکثر ۲ پرسش کوتاه فارسی — فقط پرسش‌هایی که جوابشان تحلیل را عوض می‌کند (مثلاً مدل درآمد مشخص نیست). اگر همه‌چیز روشن است، آرایه خالی باشد.
- confidence: عدد ۰ تا ۱۰۰ برای اطمینان خودت از استخراج.
- category باید دقیقاً یکی از این‌ها باشد: ${IDEA_CATEGORIES.join("، ")}.
- tags: ۲ تا ۵ برچسب کوتاه فارسی بدون «#».
- چیزی که معلوم نیست را با حدسِ بلندپروازانه پر نکن؛ بنویس معلوم نیست.`;

export function buildIdeaIntakeMessages(sentence: string): LlmMessage[] {
  // The sentence is pure DATA — sanitize before interpolation (injection guard).
  const safeSentence = sanitizeUntrustedText(sentence, 500).text;
  return [
    { role: "system", content: hardenSystemPrompt(INTAKE_SYSTEM) },
    { role: "user", content: `جمله‌ی کاربر: «${safeSentence}»\nپروفایل ایده را در JSON استخراج کن.` },
  ];
}
