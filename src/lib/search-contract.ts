/**
 * Global search contract (wave #87 — «جست‌وجوی سراسری واقعی»).
 * Client-safe: NO server imports (no db, no ai) so the ⌘K palette and any
 * other surface can share the exact same types/ordering/labels as the API.
 * Honesty rules carried here: hrefs point to REAL routes only (the merged
 * tab URLs of wave #86), subtitles come from real fields or are null —
 * never fabricated — and an empty result set is an honest empty.
 *
 * Wave #88 — «فیلترهای پیشنهادی هوشمند + جست‌وجوی داخل متن با هایلایت»:
 * every hit now carries WHERE the query actually matched (title vs body
 * text) and, when the match lives in body text, a REAL windowed excerpt of
 * that text — plus server-derived smart filter chips built ONLY from the
 * real returned counts (arithmetic, no AI). The pure helpers below are the
 * ONE matching implementation for the whole wave: exact substring for
 * Persian (the documented SQLite connector semantics) with the same
 * ASCII case-insensitive fallback LIKE has, shared by the server service
 * and the palette highlighter so tests pin behavior once.
 */

export type SearchType =
  | "idea"
  | "project"
  | "task"
  | "risk"
  | "decision"
  | "evidence"
  | "attempt"
  | "pause"
  | "opportunity"
  | "transaction";

/** Stable render order for result groups (the product's own funnel). */
export const SEARCH_TYPE_ORDER: readonly SearchType[] = [
  "idea",
  "project",
  "task",
  "risk",
  "decision",
  "evidence",
  "attempt",
  "pause",
  "opportunity",
  "transaction",
] as const;

/** Persian group headings — one per family, shown only when the family has real hits. */
export const SEARCH_TYPE_LABELS: Record<SearchType, string> = {
  idea: "ایده‌ها",
  project: "پروژه‌ها",
  task: "وظایف",
  risk: "ریسک‌ها",
  decision: "تصمیم‌ها",
  evidence: "اسناد و شواهد",
  attempt: "تلاش‌های راهبردی",
  pause: "توقف‌ها",
  opportunity: "فرصت‌های درآمدی",
  transaction: "تراکنش‌ها",
};

/** Per-family cap — the API never returns more than this per family. */
export const SEARCH_FAMILY_CAP = 5;

/** Minimum query length (same contract as the ideas search). */
export const SEARCH_MIN_QUERY = 2;

/** Wave #88 — max chips the server suggests (the client always adds «همه» itself). */
export const SEARCH_SUGGESTION_CAP = 5;

/** Wave #88 — snippet geometry: how much context surrounds the real match. */
export const SEARCH_SNIPPET_RADIUS = 34;

/** Wave #88 — the «در متن» chip label (body-text-only matches). */
export const SEARCH_BODY_CHIP_LABEL = "در متن";

/**
 * Wave #89 — «صفحهٔ اختصاصی نتایج جست‌وجو»: the palette's «در متن» chip
 * no longer narrows the tiny palette view — it REDIRECTS here. One path,
 * one scope param, ONE URL builder shared by the palette and the page so
 * tests pin the shape once and the two surfaces can never drift.
 */
export const SEARCH_PAGE_PATH = "/search";
/** Wave #89 — the scope param that opens the page on body-text matches. */
export const SEARCH_PAGE_IN_PARAM = "in";
export const SEARCH_IN_BODY_PARAM_VALUE = "body";

/**
 * Wave #89 push — the family param: a deep-linkable narrowed view on the
 * dedicated results page (/search?q=…&family=task). The URL is the single
 * source of truth for the page's whole view state (q + in + family), so a
 * filtered results view is refresh-safe, shareable and back/forward-correct.
 * An unknown family value is an honest null — never a guess.
 */
export const SEARCH_PAGE_FAMILY_PARAM = "family";

/** Wave #89 — badge on a hit whose match lives ONLY in body text. */
export const SEARCH_BODY_HIT_BADGE = "یافته در متن";

/**
 * Wave #89 — the ONE URL builder for the dedicated results page:
 * /search?q=<encoded>, &in=body when the body scope is requested and
 * &family=<type> when a family filter is requested. The family param is
 * appended ONLY in the all-scope — the «در متن» view crosses families by
 * design, so a builder output that carries both would promise what the
 * page honestly ignores. The query is always encodeURIComponent-ed — a
 * Persian or special-char query must survive the URL round-trip
 * byte-identical.
 */
export function searchPageHref(q: string, inBody: boolean, family: SearchType | null = null): string {
  let href = `${SEARCH_PAGE_PATH}?q=${encodeURIComponent(q)}`;
  if (inBody) href += `&${SEARCH_PAGE_IN_PARAM}=${SEARCH_IN_BODY_PARAM_VALUE}`;
  else if (family) href += `&${SEARCH_PAGE_FAMILY_PARAM}=${family}`;
  return href;
}

/**
 * Wave #89 push — the ONE parser for the family URL param: a value is a
 * real family filter only when it is an exact member of SEARCH_TYPE_ORDER;
 * anything else (absent, stale, hand-edited) is an honest null — the page
 * then renders the unfiltered view, never a guessed family.
 */
export function parseSearchFamilyParam(value: string | undefined): SearchType | null {
  if (!value) return null;
  return (SEARCH_TYPE_ORDER as readonly string[]).includes(value) ? (value as SearchType) : null;
}

/** Wave #88 — where the query actually matched within a hit. */
export type SearchMatchField = "title" | "body";

export interface SearchHit {
  type: SearchType;
  id: string;
  title: string;
  /** Real extra context from the row itself (category/status) or null. */
  subtitle: string | null;
  /** REAL deep link — built server-side, the single source of truth. */
  href: string;
  /**
   * Wave #88 — the real match location: "title" when the rendered heading
   * itself contains the query, "body" when ONLY a prose field matched (a
   * hit you would never find by scanning titles).
   */
  matchField: SearchMatchField;
  /**
   * Wave #88 — a REAL excerpt of the matched body text (task/idea/project/
   * risk/opportunity description, decision reason, evidence content, pause
   * next action, transaction description) windowed around the query's first
   * occurrence. Null when the match lives only in the already-rendered
   * title/subtitle — never fabricated, never duplicated.
   */
  snippet: string | null;
}

/** Wave #88 — one smart suggested filter chip, derived from the REAL result set. */
export interface SearchFilterSuggestion {
  /** "family" narrows to one SearchType; "body" keeps only body-text matches. */
  kind: "family" | "body";
  /** For kind="family" the family; for kind="body" — null. */
  type: SearchType | null;
  /** Persian chip label (the family label, or «در متن»). */
  label: string;
  /** The REAL returned count this chip narrows to — honest, never estimated. */
  count: number;
}

export interface SearchResponse {
  q: string;
  results: SearchHit[];
  /** Honest count of RETURNED hits per family (capped — not the total rows in the DB). */
  counts: Record<SearchType, number>;
  /** Wave #88 — hits whose match is in body text ONLY (invisible in any title). */
  bodyMatchCount: number;
  /** Wave #88 — the smart suggested filters: real counts, ordered desc, capped. */
  suggestions: SearchFilterSuggestion[];
}

/** Group hits by type in the stable order; empty families are omitted. */
export function groupSearchHits(
  results: SearchHit[],
): Array<{ type: SearchType; label: string; hits: SearchHit[] }> {
  return SEARCH_TYPE_ORDER.map((type) => ({
    type,
    label: SEARCH_TYPE_LABELS[type],
    hits: results.filter((h) => h.type === type),
  })).filter((g) => g.hits.length > 0);
}

/**
 * Wave #88 — escape regex specials so a user query is ALWAYS matched
 * literally (a query like «ق.ت» or «(فروش» is text, never a pattern).
 */
function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Wave #88 — the ONE match-finder for the whole search wave: exact
 * substring first (the documented Persian semantics of the SQLite
 * connector), then the same ASCII case-insensitive fallback LIKE has.
 * Returns -1 when absent — never a guess.
 */
export function findMatchIndex(text: string, q: string): number {
  if (!q) return -1;
  const exact = text.indexOf(q);
  if (exact >= 0) return exact;
  const m = new RegExp(escapeRegExp(q), "i").exec(text);
  return m ? m.index : -1;
}

/**
 * Wave #88 — the real in-text excerpt: whitespace collapsed, windowed
 * around the query's first occurrence, ellipses only where text was cut.
 * Null when the query does not occur — never a fabricated window.
 */
export function buildSnippet(text: string, q: string): string | null {
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean || !q) return null;
  const idx = findMatchIndex(clean, q);
  if (idx < 0) return null;
  const start = Math.max(0, idx - SEARCH_SNIPPET_RADIUS);
  const end = Math.min(clean.length, idx + q.length + SEARCH_SNIPPET_RADIUS);
  let out = clean.slice(start, end);
  if (start > 0) out = "…" + out;
  if (end < clean.length) out += "…";
  return out;
}

/** One rendered piece of text with its match flag — the palette's highlight input. */
export interface HighlightPart {
  text: string;
  match: boolean;
}

/**
 * Wave #88 — split text into literal/matched parts for the <mark>
 * highlight. The SAME matching semantics as the server (exact Persian
 * substring + ASCII case fold), applied globally. An empty query renders
 * the text untouched — the palette never highlights a term that was not
 * really searched.
 */
export function highlightParts(text: string, q: string): HighlightPart[] {
  if (!q) return [{ text, match: false }];
  const parts: HighlightPart[] = [];
  const re = new RegExp(escapeRegExp(q), "gi");
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    if (m.index > last) parts.push({ text: text.slice(last, m.index), match: false });
    parts.push({ text: m[0], match: true });
    last = m.index + m[0].length;
    if (m[0].length === 0) re.lastIndex += 1; // paranoia for empty matches
  }
  if (last < text.length) parts.push({ text: text.slice(last), match: false });
  return parts;
}

/**
 * Wave #88 — the smart suggested filters, derived ONLY from the real
 * returned counts: one chip per family with real hits + the «در متن» chip
 * when body-only matches exist. Ordered by count desc with STABLE ties
 * (family order wins, the body chip is appended last), capped at
 * SEARCH_SUGGESTION_CAP. Pure arithmetic — no AI, nothing staged.
 */
export function buildSuggestions(
  counts: Record<SearchType, number>,
  bodyMatchCount: number,
): SearchFilterSuggestion[] {
  const chips: SearchFilterSuggestion[] = SEARCH_TYPE_ORDER.filter((t) => counts[t] > 0).map(
    (t) => ({ kind: "family" as const, type: t, label: SEARCH_TYPE_LABELS[t], count: counts[t] }),
  );
  if (bodyMatchCount > 0) {
    chips.push({ kind: "body", type: null, label: SEARCH_BODY_CHIP_LABEL, count: bodyMatchCount });
  }
  return chips.sort((a, b) => b.count - a.count).slice(0, SEARCH_SUGGESTION_CAP);
}

/**
 * The real route each family deep-links to (wave #86 merged-tab URLs).
 * Kept here so tests can pin the href contract in ONE place.
 */
export const SEARCH_TYPE_HREFS: Record<SearchType, string> = {
  idea: "/ideas",
  project: "/projects",
  task: "/tasks",
  risk: "/risks",
  decision: "/risks?tab=decisions",
  evidence: "/risks?tab=evidence",
  attempt: "/adaptive",
  pause: "/adaptive?tab=pauses",
  opportunity: "/finance?tab=opportunities",
  transaction: "/finance",
};
