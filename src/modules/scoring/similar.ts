/**
 * Similar-idea detection (V1: lexical; semantic AI matching is a V5 option).
 * Pure and unit-tested. Persian normalization: Arabic Yeh/Kaf → Persian,
 * ZWNJ removal, diacritics removal, Arabic-Indic digits → Latin.
 */

const STOPWORDS = new Set([
  "و", "در", "به", "از", "که", "این", "با", "برای", "یک", "های", "را", "است", "هست",
  "the", "a", "an", "of", "for", "and", "or", "in", "on", "to", "is", "app", "site",
]);

export function normalizeText(input: string): string {
  return input
    .toLowerCase()
    .replace(/[\u064B-\u0652\u0670]/g, "") // diacritics
    .replace(/\u200c/g, " ") // ZWNJ → space
    .replace(/[ي]/g, "ی")
    .replace(/[ك]/g, "ک")
    .replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)))
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function tokenize(input: string): string[] {
  return normalizeText(input)
    .split(" ")
    .filter((t) => t.length > 1 && !STOPWORDS.has(t));
}

function jaccard(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let inter = 0;
  for (const t of a) if (b.has(t)) inter++;
  const union = a.size + b.size - inter;
  return inter / union;
}

export interface SimilarityResult {
  score: number; // 0..1
  sharedTokens: string[];
}

/**
 * Score a pair from PRE-TOKENIZED sets — lets callers (duplicate scanner)
 * tokenize once per idea instead of twice per pair. Semantically identical
 * to similarity(a, b).
 */
export function similarityFromTokens(
  ta: Set<string>,
  tb: Set<string>
): SimilarityResult {
  const score = jaccard(ta, tb);
  const shared = [...ta].filter((t) => tb.has(t));
  return { score, sharedTokens: shared };
}

export function similarity(a: string, b: string): SimilarityResult {
  return similarityFromTokens(new Set(tokenize(a)), new Set(tokenize(b)));
}

export const SIMILARITY_THRESHOLD = 0.3;

export function isSimilar(a: string, b: string): boolean {
  const ta = tokenize(a);
  const tb = tokenize(b);
  const { score, sharedTokens } = similarityFromTokens(new Set(ta), new Set(tb));
  // containment rule: a short title fully covered by another is also "similar"
  const contained = sharedTokens.length > 0 && sharedTokens.length >= Math.min(3, Math.max(1, Math.min(ta.length, tb.length))) && score >= 0.25;
  return score >= SIMILARITY_THRESHOLD || contained;
}
