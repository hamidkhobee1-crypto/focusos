/**
 * Wave #52 (audit §5) — REAL market research over the web-search provider:
 * four research intents (competitors / pricing / market size / channels)
 * built from the user's OWN idea, executed against the same optional
 * Brave-compatible provider the radar already uses.
 *
 * Honesty contract (identical DNA to opportunityWebSearch, Phase D):
 * - Nothing is fabricated: every hit comes from a real provider response
 *   with its real URL; with no configured provider the outcome is honestly
 *   "unconfigured" and the UI guides to manual research.
 * - NOTHING IS PERSISTED — queries and hits are read-only, no DB row and no
 *   audit row (same contract as /api/opportunities/search).
 * - Freshness is computed ONLY from real signals (the provider's age field,
 *   or an explicit date found in the result text) and is always labeled with
 *   HOW it was determined (dateBasis). No signal → honestly UNKNOWN.
 *   Wave #55: Persian sources are now first-class — Persian relative ages
 *   («۳ روز پیش»، «امروز») and Jalali content dates (۱۴۰۳/۰۵/۱۲) parse through
 *   a deterministic, independently-verified Jalali→Gregorian conversion;
 *   impossible dates yield nothing, never a guess.
 * - Dedupe is deterministic: normalized URL first, then same-host + same
 *   title prefix; the first occurrence wins and keeps its intent.
 *
 * Pure functions are exported for unit tests; runMarketResearch is the
 * orchestrator (bounded, never throws — failures degrade honestly).
 */

import { resolveSearchProvider, webSearch } from "@/lib/search/provider";

/* ------------------------------ vocabulary ------------------------------ */

export const RESEARCH_INTENTS = [
  "competitors",
  "pricing",
  "market_size",
  "channels",
] as const;
export type ResearchIntent = (typeof RESEARCH_INTENTS)[number];

export const RESEARCH_INTENT_LABELS: Record<ResearchIntent, string> = {
  competitors: "رقبا",
  pricing: "قیمت‌گذاری",
  market_size: "اندازهٔ بازار",
  channels: "کانال فروش",
};

export const RESEARCH_FRESHNESSES = [
  "FRESH",
  "AGING",
  "STALE",
  "UNKNOWN",
] as const;
export type ResearchFreshness = (typeof RESEARCH_FRESHNESSES)[number];

export const RESEARCH_FRESHNESS_LABELS: Record<ResearchFreshness, string> = {
  FRESH: "تازه (زیر ۶ ماه)",
  AGING: "میان‌سال (۶ تا ۲۴ ماه)",
  STALE: "کهنه (بیش از ۲۴ ماه)",
  UNKNOWN: "بی‌تاریخ",
};

/** How the freshness was determined — never shown without its basis. */
export type ResearchDateBasis = "provider_age" | "content_date";

export interface ResearchQuery {
  intent: ResearchIntent;
  query: string;
}

export interface ResearchHit {
  title: string;
  url: string;
  snippet: string;
  /** Real host from the hit URL (never fabricated). */
  domain: string;
  intent: ResearchIntent;
  freshness: ResearchFreshness;
  dateBasis?: ResearchDateBasis;
  /** ISO date when a real signal produced one (never guessed). */
  publishedAt?: string;
}

export interface ResearchStats {
  queriesRun: number;
  queriesFailed: number;
  rawHits: number;
  hitsAfterDedupe: number;
  duplicatesDropped: number;
  byIntent: Record<ResearchIntent, number>;
  byFreshness: Record<ResearchFreshness, number>;
}

export type MarketResearchOutcome =
  | { status: "unconfigured"; message: string }
  | { status: "error"; message: string }
  | { status: "ok"; hits: ResearchHit[]; stats: ResearchStats };

/* ------------------------- inputs and sanitizing ------------------------- */

export interface ResearchIdeaInput {
  title: string;
  category: string;
  tags: string;
}

/** Control characters never belong in an outbound query or a served hit. */
function stripControlChars(text: string): string {
  return text.replace(/[\u0000-\u001F\u007F]+/g, " ").replace(/\s+/g, " ").trim();
}

function cap(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

/**
 * Build 2 queries per intent (Persian + English) from the user's own idea.
 * The idea text goes out to the search provider — the same trust level as
 * the existing user-typed search — so it is capped and stripped of control
 * characters first. With an empty idea the builder still emits generic
 * category-level queries (honest: the research is then explicitly generic).
 */
export function buildResearchQueries(idea: ResearchIdeaInput): ResearchQuery[] {
  const topic = cap(stripControlChars(idea.title || idea.category) || "این محصول", 60);
  const category = cap(stripControlChars(idea.category) || "محصول", 40);
  return [
    { intent: "competitors", query: cap(`${topic} رقبا جایگزین`, 120) },
    { intent: "competitors", query: cap(`${topic} competitors alternatives`, 120) },
    { intent: "pricing", query: cap(`${category} مدل قیمت‌گذاری درآمدی`, 120) },
    { intent: "pricing", query: cap(`${topic} pricing model`, 120) },
    { intent: "market_size", query: cap(`${category} اندازهٔ بازار رشد`, 120) },
    { intent: "market_size", query: cap(`${topic} market size growth`, 120) },
    { intent: "channels", query: cap(`${topic} کانال فروش توزیع`, 120) },
    { intent: "channels", query: cap(`${topic} sales channel distribution`, 120) },
  ];
}

/**
 * Only http(s) URLs are ever served or counted — a javascript:/data: URL in
 * a provider response must not become a clickable link in the UI.
 */
function safeHttpUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!/^https?:\/\//i.test(trimmed)) return null;
  if (trimmed.length > 500) return null;
  return trimmed;
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./i, "").toLowerCase();
  } catch {
    return "";
  }
}

export function sanitizeResearchHit(
  hit: { title: string; url: string; snippet: string },
  intent: ResearchIntent
): ResearchHit | null {
  const url = safeHttpUrl(hit.url);
  if (!url) return null;
  const title = cap(stripControlChars(hit.title), 200);
  if (!title) return null;
  return {
    title,
    url,
    snippet: cap(stripControlChars(hit.snippet), 500),
    domain: hostOf(url),
    intent,
    freshness: "UNKNOWN",
  };
}

/* ------------------------------- freshness ------------------------------- */

const FRESH_DAYS = 182; // under ~6 months
const STALE_DAYS = 730; // over ~24 months

function isoOf(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/* ----------------------- Persian freshness signals ----------------------- */

/**
 * Wave #55 — Persian (۰-۹) and Arabic-Indic (٠-٩) digits → ASCII. Persian
 * sources write dates and ages natively in these digits; without this
 * normalization an explicitly-written Persian date would be swallowed by
 * the honest UNKNOWN. Normalization is a pure digit swap — nothing else
 * in the text is touched.
 */
export function normalizePersianDigits(text: string): string {
  return text
    .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660));
}

/** Small closed word-number map — anything outside stays UNKNOWN (no arithmetic on words). */
const PERSIAN_WORD_NUMBERS: Record<string, number> = {
  "یک": 1,
  "دو": 2,
  "سه": 3,
  "چهار": 4,
  "پنج": 5,
  "شش": 6,
  "هفت": 7,
  "هشت": 8,
  "نه": 9,
  "ده": 10,
  "یازده": 11,
  "دوازده": 12,
  "پانزده": 15,
  "بیست": 20,
  "سی": 30,
  "چهل": 40,
  "پنجاه": 50,
};

const DAY_MS = 86_400_000;
const PERSIAN_UNIT_MS: Record<string, number> = {
  "روز": DAY_MS,
  "هفته": 7 * DAY_MS,
  "ماه": 30 * DAY_MS,
  "سال": 365 * DAY_MS,
};

/**
 * Wave #55 — Persian relative ages («۳ روز پیش»، «یک ماه پیش»، «قبل از ۲ سال»)،
 * «امروز»/«دیروز». Same fixed-length months/years as the English relative
 * parser (documented approximation). Only fully-formed phrases parse;
 * anything else stays UNKNOWN — never a guess.
 */
function parsePersianRelativeAge(text: string, now: Date): { date: Date } | null {
  const t = normalizePersianDigits(text);
  if (/^\s*امروز\s*$/.test(t)) return { date: now };
  if (/^\s*دیروز\s*$/.test(t)) return { date: new Date(now.getTime() - DAY_MS) };
  const words = Object.keys(PERSIAN_WORD_NUMBERS).join("|");
  const rel = new RegExp(
    `(?:قبل از\\s*)?(\\d+|${words})[\\s\\u200C]*(روز|هفته|ماه|سال)[\\u0654]?(?:\\u200C?ها)?[\\s\\u200C]*(?:پیش|قبل)`
  ).exec(t);
  if (!rel) return null;
  const numRaw = rel[1] ?? "";
  const n = /^\d+$/.test(numRaw)
    ? Number.parseInt(numRaw, 10)
    : PERSIAN_WORD_NUMBERS[numRaw];
  const unitMs = PERSIAN_UNIT_MS[rel[2] ?? ""];
  if (!Number.isFinite(n) || n < 0 || unitMs === undefined) return null;
  return { date: new Date(now.getTime() - n * unitMs) };
}

/**
 * Wave #55 — the 33-year-cycle Jalali→Gregorian conversion, exact over its
 * honest domain 1178..1633. Impossible dates return null (1402/12/30 does
 * not exist; 1403/12/30 does — the leap check is part of the validity,
 * never silently "corrected"). Anchor pairs unit-tested against an
 * independent reference implementation.
 */
export function isJalaliLeap(jy: number): boolean {
  const r = jy % 33;
  return r === 1 || r === 5 || r === 9 || r === 13 || r === 17 || r === 22 || r === 26 || r === 30;
}

export function jalaliToGregorian(
  jy: number,
  jm: number,
  jd: number
): { gy: number; gm: number; gd: number } | null {
  if (!Number.isInteger(jy) || !Number.isInteger(jm) || !Number.isInteger(jd)) return null;
  if (jy < 1178 || jy > 1633) return null;
  if (jm < 1 || jm > 12 || jd < 1) return null;
  if (jm <= 6 && jd > 31) return null;
  if (jm >= 7 && jm <= 11 && jd > 30) return null;
  if (jm === 12 && jd > (isJalaliLeap(jy) ? 30 : 29)) return null;
  const shifted = jy + 1595;
  let days =
    -355668 +
    365 * shifted +
    Math.floor(shifted / 33) * 8 +
    Math.floor(((shifted % 33) + 3) / 4) +
    jd +
    (jm < 7 ? (jm - 1) * 31 : (jm - 7) * 30 + 186);
  let gy = 400 * Math.floor(days / 146097);
  days %= 146097;
  if (days > 36524) {
    days -= 1;
    gy += 100 * Math.floor(days / 36524);
    days %= 36524;
    if (days >= 365) days += 1;
  }
  gy += 4 * Math.floor(days / 1461);
  days %= 1461;
  if (days > 365) {
    gy += Math.floor((days - 1) / 365);
    days = (days - 1) % 365;
  }
  let gd = days + 1;
  const gregLeap = (gy % 4 === 0 && gy % 100 !== 0) || gy % 400 === 0;
  const monthDays = [31, gregLeap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  let gm = 1;
  while (gm <= 12 && gd > (monthDays[gm - 1] ?? 31)) {
    gd -= monthDays[gm - 1] ?? 31;
    gm += 1;
  }
  if (gm > 12) return null; // defensive — unreachable for valid Jalali input
  return { gy, gm, gd };
}

function classifyByDate(date: Date, now: Date): ResearchFreshness {
  const days = (now.getTime() - date.getTime()) / 86_400_000;
  if (days < 0) return "UNKNOWN"; // future date = malformed, not "fresh"
  if (days < FRESH_DAYS) return "FRESH";
  if (days < STALE_DAYS) return "AGING";
  return "STALE";
}

/**
 * Parse the provider's own age signal: ISO datetimes, the common English
 * relative forms ("3 days ago", "2 months ago", "1 year ago") and — wave
 * #55 — Persian relative forms («۳ روز پیش»، «یک ماه پیش»، «امروز»). Anything
 * else is NOT parsed — an unparseable age stays UNKNOWN instead of a guess.
 */
export function parseProviderAge(
  age: string,
  now: Date
): { date: Date; basis: ResearchDateBasis } | null {
  const text = stripControlChars(age);
  if (!text) return null;
  const iso = Date.parse(text);
  if (Number.isFinite(iso)) return { date: new Date(iso), basis: "provider_age" };
  const rel = text.match(/^(\d+)\s+(day|week|month|year)s?\s+ago/i);
  if (rel) {
    const n = Number.parseInt(rel[1] ?? "", 10);
    const unit = (rel[2] ?? "").toLowerCase();
    if (Number.isFinite(n) && n >= 0) {
      const ms =
        unit === "day"
          ? n * 86_400_000
          : unit === "week"
            ? n * 7 * 86_400_000
            : unit === "month"
              ? n * 30 * 86_400_000
              : n * 365 * 86_400_000;
      return { date: new Date(now.getTime() - ms), basis: "provider_age" };
    }
  }
  const persian = parsePersianRelativeAge(text, now);
  if (persian) return { date: persian.date, basis: "provider_age" };
  return null;
}

/**
 * An explicit date WRITTEN in the result text (content date, not publish
 * date): Gregorian (2025/03/10) and — wave #55 — Jalali (۱۴۰۳/۰۵/۱۲،
 * 1403-5-12) with Persian or Latin digits. The Jalali conversion is exact
 * and an impossible Jalali date (۱۴۰۲/۱۲/۳۰) yields NO date — never a guess.
 */
function parseContentDate(text: string): Date | null {
  const normalized = normalizePersianDigits(text);
  const m = normalized.match(/\b(20\d{2})[-/](0[1-9]|1[0-2])[-/](0[1-9]|[12]\d|3[01])\b/);
  if (m) {
    const date = new Date(`${m[1]}-${m[2]}-${m[3]}T00:00:00Z`);
    return Number.isFinite(date.getTime()) ? date : null;
  }
  const j = normalized.match(/\b(1[3-5]\d{2})([-/.])(0?[1-9]|1[0-2])\2(0?[1-9]|[12]\d|3[01])\b/);
  if (j) {
    const conv = jalaliToGregorian(
      Number.parseInt(j[1] ?? "", 10),
      Number.parseInt(j[3] ?? "", 10),
      Number.parseInt(j[4] ?? "", 10)
    );
    if (!conv) return null;
    const pad = (n: number) => String(n).padStart(2, "0");
    const date = new Date(`${conv.gy}-${pad(conv.gm)}-${pad(conv.gd)}T00:00:00Z`);
    return Number.isFinite(date.getTime()) ? date : null;
  }
  return null;
}

/**
 * Freshness from real signals only, always labeled with its basis:
 * 1. the provider's age field (provider_age — the closest thing to publish date;
 *    ISO, English or — wave #55 — Persian relative forms),
 * 2. an explicit date inside the title/snippet (content_date — what the page says;
 *    Gregorian or — wave #55 — Jalali),
 * 3. otherwise UNKNOWN (never guessed).
 */
export function classifyFreshness(
  hit: { title: string; snippet: string; freshness: ResearchFreshness; dateBasis?: ResearchDateBasis; publishedAt?: string },
  age: string | undefined,
  now: Date
): void {
  if (age) {
    const parsed = parseProviderAge(age, now);
    if (parsed) {
      hit.freshness = classifyByDate(parsed.date, now);
      hit.dateBasis = parsed.basis;
      hit.publishedAt = isoOf(parsed.date);
      return;
    }
  }
  const content = parseContentDate(`${hit.title} ${hit.snippet}`);
  if (content) {
    hit.freshness = classifyByDate(content, now);
    hit.dateBasis = "content_date";
    hit.publishedAt = isoOf(content);
    return;
  }
  hit.freshness = "UNKNOWN";
  delete hit.dateBasis;
  delete hit.publishedAt;
}

/* --------------------------------- dedupe -------------------------------- */

const TRACKING_PARAMS = /^(utm_|gclid|fbclid|mc_cid|mc_eid|ref_?)/i;

/**
 * Deterministic URL identity: lowercase host (www. stripped), hash removed,
 * tracking params removed, path kept, trailing slash removed. Different
 * tracking variants of the same page collapse to one entry.
 */
export function normalizeUrlKey(raw: string): string {
  try {
    const url = new URL(raw);
    const keep: Array<[string, string]> = [];
    const params = [...url.searchParams.entries()].sort(([a], [b]) => a.localeCompare(b));
    for (const [k, v] of params) {
      if (!TRACKING_PARAMS.test(k)) keep.push([k, v]);
    }
    const qs = keep.map(([k, v]) => `${k}=${v}`).join("&");
    const host = url.hostname.replace(/^www\./i, "").toLowerCase();
    const path = url.pathname.replace(/\/+$/, "");
    return `${host}${path}${qs ? `?${qs}` : ""}`;
  } catch {
    return raw.trim().toLowerCase();
  }
}

/**
 * URL-key dedupe first; then same-host + same-title-prefix (the same page
 * listed with different URL variants). The FIRST occurrence wins and keeps
 * its intent — deterministic and stable.
 */
export function dedupeResearchHits(hits: ResearchHit[]): {
  hits: ResearchHit[];
  dropped: number;
} {
  const seenUrl = new Set<string>();
  const seenTitle = new Set<string>();
  const kept: ResearchHit[] = [];
  for (const hit of hits) {
    const urlKey = normalizeUrlKey(hit.url);
    const titleKey = `${hit.domain}|${stripControlChars(hit.title).slice(0, 40)}`;
    if (seenUrl.has(urlKey) || seenTitle.has(titleKey)) continue;
    seenUrl.add(urlKey);
    seenTitle.add(titleKey);
    kept.push(hit);
  }
  return { hits: kept, dropped: hits.length - kept.length };
}

/* ------------------------------ orchestrator ----------------------------- */

const UNCONFIGURED_MESSAGE =
  "سرویس جست‌وجوی وب در این استقرار فعال نشده است؛ پژوهش واقعی وب در دسترس نیست — نام رقبا، قیمت‌ها و اندازهٔ بازار را دستی از منابعی که خودتان می‌شناسید وارسی کنید.";

const FAILURE_MESSAGES: Record<string, string> = {
  http: "سرویس جست‌وجو پاسخ معتبر نداد؛ بعداً دوباره تلاش کنید.",
  bad_output: "پاسخ سرویس جست‌وجو ساختار مورد انتظار را نداشت؛ هیچ نتیجه‌ای نمایش داده نمی‌شود.",
};

export async function runMarketResearch(
  idea: ResearchIdeaInput,
  env: Record<string, string | undefined> | null | undefined,
  fetchImpl: typeof fetch = fetch,
  now: Date = new Date()
): Promise<MarketResearchOutcome> {
  const config = resolveSearchProvider(env);
  if (!config) {
    return { status: "unconfigured", message: UNCONFIGURED_MESSAGE };
  }

  const queries = buildResearchQueries(idea);
  const outcomes = await Promise.allSettled(
    queries.map((q) => webSearch(config, q.query, fetchImpl))
  );

  const raw: ResearchHit[] = [];
  let failed = 0;
  let shapeFailures = 0;

  outcomes.forEach((outcome, index) => {
    const intent = queries[index]?.intent ?? "competitors";
    if (outcome.status !== "fulfilled") {
      failed += 1;
      return;
    }
    const result = outcome.value;
    if ("failure" in result) {
      failed += 1;
      if (result.failure.kind === "bad_output") shapeFailures += 1;
      return;
    }
    for (const r of result.results) {
      const hit = sanitizeResearchHit(r, intent);
      if (hit) {
        classifyFreshness(hit, (r as { age?: string }).age, now);
        raw.push(hit);
      }
    }
  });

  if (raw.length === 0) {
    const kind = shapeFailures > 0 ? "bad_output" : "http";
    return {
      status: "error",
      message: FAILURE_MESSAGES[kind] ?? FAILURE_MESSAGES.http ?? "",
    };
  }

  const { hits, dropped } = dedupeResearchHits(raw);

  const byIntent = Object.fromEntries(RESEARCH_INTENTS.map((i) => [i, 0])) as Record<
    ResearchIntent,
    number
  >;
  const byFreshness = Object.fromEntries(RESEARCH_FRESHNESSES.map((f) => [f, 0])) as Record<
    ResearchFreshness,
    number
  >;
  for (const hit of hits) {
    byIntent[hit.intent] += 1;
    byFreshness[hit.freshness] += 1;
  }

  const stats: ResearchStats = {
    queriesRun: queries.length,
    queriesFailed: failed,
    rawHits: raw.length,
    hitsAfterDedupe: hits.length,
    duplicatesDropped: dropped,
    byIntent,
    byFreshness,
  };

  // Deterministic order: by intent (the RESEARCH_INTENTS order), then freshness
  // (known dates first), then title — stable rendering for the UI.
  const intentOrder = new Map(RESEARCH_INTENTS.map((i, idx) => [i, idx]));
  const freshOrder = new Map(RESEARCH_FRESHNESSES.map((f, idx) => [f, idx]));
  hits.sort(
    (a, b) =>
      (intentOrder.get(a.intent) ?? 99) - (intentOrder.get(b.intent) ?? 99) ||
      (freshOrder.get(a.freshness) ?? 99) - (freshOrder.get(b.freshness) ?? 99) ||
      a.title.localeCompare(b.title)
  );

  return { status: "ok", hits, stats };
}
