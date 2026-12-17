/**
 * Wave #82 — strategy fingerprinting & similarity (the meaningful-difference
 * rule of §2.2: «تغییر جزئی پارامترها نباید به‌صورت مصنوعی یک راهبرد جدید
 * محسوب شود»).
 *
 * Pure, deterministic, testable — no AI, no external service. The normalized
 * token set of a strategy title IS the strategy's fingerprint key:
 *   - Persian/Arabic characters are unified (ي→ی، ك→ک، أ/إ/آ→ا، ة→ه، ZWNJ removed)
 *   - punctuation and diacritics are stripped, digits (۱/2) are KEPT so
 *     «نسخه ۱» vs «نسخه ۲» still collide as the same strategy
 *   - Persian + English stopwords are dropped
 *   - similarity = Jaccard on the token sets
 *
 * similarity >= STRATEGY_SIMILARITY_THRESHOLD (0.6) → the same strategy:
 * cosmetic rewording cannot dodge the per-strategy cap. Genuinely different
 * approaches (different hypothesis/method/tool) share few tokens and score
 * far below the threshold. Documented honest limit: a gradual drift chain
 * (A~B~C, each pair just under the threshold) is genuinely ambiguous and is
 * NOT transitively clustered — no overclaim.
 */

import { SIMILAR_TASK_THRESHOLD, STRATEGY_SIMILARITY_THRESHOLD } from "@/lib/adaptive-constants";

const STOPWORDS = new Set([
  // Persian connectors/fillers
  "و", "در", "به", "از", "که", "این", "را", "با", "برای", "است", "بود",
  "می", "ها", "های", "هم", "یا", "تا", "روی", "شدن", "کردن", "داخل", "بر",
  "آن", "چند", "یک", "دو", "هر", "اگر", "اما", "همه", "بدون", "طی", "مثل",
  "استفاده",
  // English connectors/fillers
  "the", "a", "an", "of", "to", "with", "by", "on", "for", "and", "or",
  "via", "using", "use",
]);

const ARABIC_TO_PERSIAN: Record<string, string> = {
  "ي": "ی",
  "ك": "ک",
  "أ": "ا",
  "إ": "ا",
  "آ": "ا",
  "ة": "ه",
  "ؤ": "و",
  "ئ": "ی",
  "\u200c": " ", // ZWNJ → space
};

/** Normalize raw text: unify Arabic/Persian, strip punctuation/diacritics. */
export function normalizeText(text: string): string {
  let out = text.toLowerCase();
  for (const [from, to] of Object.entries(ARABIC_TO_PERSIAN)) {
    out = out.split(from).join(to);
  }
  // Arabic diacritics (tashkeel) + tatweel
  out = out.replace(/[\u064B-\u065F\u0670\u0640]/g, "");
  // Anything that is not a letter (any script), a digit or a space → space
  out = out.replace(/[^\p{L}\p{N}\s]/gu, " ");
  return out.replace(/\s+/g, " ").trim();
}

const DIGIT_RE = /[0-9\u06F0-\u06F9\u0660-\u0669]/;

/** Significant tokens: length ≥ 2, or a bare number (versions, counts). */
export function tokens(text: string): string[] {
  const normalized = normalizeText(text);
  if (!normalized) return [];
  return normalized
    .split(" ")
    .filter((t) => t.length >= 2 || DIGIT_RE.test(t))
    .filter((t) => !STOPWORDS.has(t));
}

/**
 * The strategy fingerprint: sorted unique significant tokens joined with a
 * space. Two titles with the SAME key are trivially the same strategy.
 */
export function strategyKey(title: string): string {
  return Array.from(new Set(tokens(title))).sort().join(" ");
}

/** Jaccard similarity of the token sets (0..1; 1 = identical). */
export function similarity(titleA: string, titleB: string): number {
  const a = new Set(tokens(titleA));
  const b = new Set(tokens(titleB));
  if (a.size === 0 && b.size === 0) return 1;
  if (a.size === 0 || b.size === 0) return 0;
  let inter = 0;
  for (const t of a) if (b.has(t)) inter += 1;
  const union = a.size + b.size - inter;
  return inter / union;
}

/** Is `candidate` the SAME strategy as `previous` under the contract threshold? */
export function isSameStrategy(candidate: string, previous: string): boolean {
  return similarity(candidate, previous) >= STRATEGY_SIMILARITY_THRESHOLD;
}

/** Do these two TASK titles count as similar for the memory retrieval? */
export function areSimilarTasks(titleA: string, titleB: string): boolean {
  return similarity(titleA, titleB) >= SIMILAR_TASK_THRESHOLD;
}
