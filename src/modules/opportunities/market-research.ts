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

function classifyByDate(date: Date): ResearchFreshness {
  const days = (Date.now() - date.getTime()) / 86_400_000;
  if (days < 0) return "UNKNOWN"; // future date = malformed, not "fresh"
  if (days < FRESH_DAYS) return "FRESH";
  if (days < STALE_DAYS) return "AGING";
  return "STALE";
}

/**
 * Parse the provider's own age signal: ISO datetimes and the common English
 * relative forms ("3 days ago", "2 months ago", "1 year ago"). Anything else
 * is NOT parsed — an unparseable age stays UNKNOWN instead of a guess.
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
  return null;
}

/** An explicit date WRITTEN in the result text (content date, not publish date). */
function parseContentDate(text: string): Date | null {
  const m = text.match(/\b(20\d{2})[-/](0[1-9]|1[0-2])[-/](0[1-9]|[12]\d|3[01])\b/);
  if (!m) return null;
  const date = new Date(`${m[1]}-${m[2]}-${m[3]}T00:00:00Z`);
  return Number.isFinite(date.getTime()) ? date : null;
}

/**
 * Freshness from real signals only, always labeled with its basis:
 * 1. the provider's age field (provider_age — the closest thing to publish date),
 * 2. an explicit date inside the title/snippet (content_date — what the page says),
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
      hit.freshness = classifyByDate(parsed.date);
      hit.dateBasis = parsed.basis;
      hit.publishedAt = isoOf(parsed.date);
      return;
    }
  }
  const content = parseContentDate(`${hit.title} ${hit.snippet}`);
  if (content) {
    hit.freshness = classifyByDate(content);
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
