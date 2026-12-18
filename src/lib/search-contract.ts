/**
 * Global search contract (wave #87 — «جست‌وجوی سراسری واقعی»).
 * Client-safe: NO server imports (no db, no ai) so the ⌘K palette and any
 * other surface can share the exact same types/ordering/labels as the API.
 * Honesty rules carried here: hrefs point to REAL routes only (the merged
 * tab URLs of wave #86), subtitles come from real fields or are null —
 * never fabricated — and an empty result set is an honest empty.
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

export interface SearchHit {
  type: SearchType;
  id: string;
  title: string;
  /** Real extra context from the row itself (category/status) or null. */
  subtitle: string | null;
  /** REAL deep link — built server-side, the single source of truth. */
  href: string;
}

export interface SearchResponse {
  q: string;
  results: SearchHit[];
  /** Honest count of RETURNED hits per family (capped — not the total rows in the DB). */
  counts: Record<SearchType, number>;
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
