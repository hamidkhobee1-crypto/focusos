/**
 * Wave #56 — the idea comparison board (میز مقایسهٔ ایده‌ها) — pure,
 * deterministic, unit-tested. The user's core decision ("which idea do I
 * actually run?") gets an honest side-by-side view of the ALREADY-STORED
 * scoring-v2 rows; nothing here recomputes, re-weights or invents numbers.
 *
 * Honesty contract (same DNA as the scoring engine and the radar):
 * - The board renders stored values only. Unknown criteria (migrated rows /
 *   never-assessed) render «نامشخص» and can never win a row — the neutral-50
 *   value stored in the DB is deliberately NOT shown as if it were judged.
 * - "Best in a row" only exists when a STRICT unique maximum among known
 *   values exists; an exact tie leaves the row unmarked — the board never
 *   fabricates a winner.
 * - topId follows the same rule on the final score; a tie yields no top idea
 *   and the advisory says so plainly.
 * - Everything is ADVISORY: the advisory line states that the comparison is
 *   built from the user's own recorded scores and is not market evidence.
 *
 * Pure functions only — no DB, no network. The endpoint
 * (GET /api/ideas/compare) supplies the stored rows; the client selects 2–4
 * ideas and this builder shapes the table.
 */

import { CRITERIA, type CriterionKey } from "@/modules/scoring/engine";

/** Selection bounds — 2 ideas to compare, 4 maximum (readable table). */
export const COMPARISON_MIN = 2;
export const COMPARISON_MAX = 4;

export interface ComparisonIdeaInput {
  id: string;
  title: string;
  /** The stored v2 criterion scores (0..100 ints). */
  scores: Record<CriterionKey, number>;
  /** Criteria that were never really assessed — rendered «نامشخص». */
  unknownCriteria: readonly string[];
  /** The stored final score (the engine's own output, never recomputed here). */
  finalScore: number;
  /** The three stored independent scores. */
  attractiveness: number;
  profileFit: number;
  evidence: number;
}

export interface ComparisonCell {
  /** null = unknown/not assessed — must never be displayed as a number. */
  value: number | null;
  unknown: boolean;
  /** Best in row — only on a strict unique max among known values. */
  best: boolean;
}

export interface ComparisonRow {
  key: string;
  label: string;
  /** Criterion weight in percent; 0 for independent/final rows. */
  weight: number;
  cells: ComparisonCell[];
}

export interface ComparisonResult {
  columns: Array<{ id: string; title: string; finalScore: number }>;
  /** 8 weighted criteria + 3 independent scores, in engine order. */
  rows: ComparisonRow[];
  finalRow: ComparisonRow;
  /** Highest final score — null on an exact tie (no fabricated winner). */
  topId: string | null;
  tie: boolean;
  advisory: string;
}

const INDEPENDENT_DEFS: Array<{ key: "attractiveness" | "profileFit" | "evidence"; label: string; pick: (i: ComparisonIdeaInput) => number }> = [
  { key: "attractiveness", label: "جاذبه‌ی ایده", pick: (i) => i.attractiveness },
  { key: "profileFit", label: "تناسب با شرایط شما", pick: (i) => i.profileFit },
  { key: "evidence", label: "اعتبار شواهد", pick: (i) => i.evidence },
];

const ADVISORY_TAIL = "این مقایسه فقط بر پایهٔ امتیازهای ثبت‌شدهٔ خودتان است؛ مشورتی است و مدرک بازار یا جایگزین آزمون واقعی نیست.";

/**
 * Shape the comparison table. Order-preserving (the caller decides column
 * order); duplicate ids are dropped defensively (first occurrence wins).
 * Returns null outside 2..4 ideas — the caller renders its own honest hint.
 */
export function buildIdeaComparison(
  inputs: readonly ComparisonIdeaInput[]
): ComparisonResult | null {
  if (inputs.length < COMPARISON_MIN || inputs.length > COMPARISON_MAX) return null;

  const seen = new Set<string>();
  const ideas: ComparisonIdeaInput[] = [];
  for (const input of inputs) {
    if (seen.has(input.id)) continue;
    seen.add(input.id);
    ideas.push(input);
  }
  if (ideas.length < COMPARISON_MIN) return null;

  const cellsFor = (pick: (i: ComparisonIdeaInput) => number, unknownOf: (i: ComparisonIdeaInput) => boolean): ComparisonCell[] => {
    const values = ideas.map((idea) => ({
      idea,
      unknown: unknownOf(idea),
      value: pick(idea),
    }));
    // Best = STRICT unique max among the KNOWN values only.
    let bestIndex = -1;
    let bestValue = -Infinity;
    let tie = false;
    values.forEach((v, index) => {
      if (v.unknown) return;
      if (v.value > bestValue) {
        bestValue = v.value;
        bestIndex = index;
        tie = false;
      } else if (v.value === bestValue) {
        tie = true;
      }
    });
    return values.map((v, index) => ({
      value: v.unknown ? null : v.value,
      unknown: v.unknown,
      best: !tie && index === bestIndex,
    }));
  };

  const rows: ComparisonRow[] = [];
  for (const def of CRITERIA) {
    rows.push({
      key: def.key,
      label: def.label,
      weight: def.weight,
      cells: cellsFor(
        (i) => i.scores[def.key],
        (i) => i.unknownCriteria.includes(def.key)
      ),
    });
  }
  for (const def of INDEPENDENT_DEFS) {
    rows.push({
      key: def.key,
      label: def.label,
      weight: 0,
      cells: cellsFor(def.pick, () => false),
    });
  }
  const finalRow: ComparisonRow = {
    key: "finalScore",
    label: "امتیاز نهایی",
    weight: 0,
    cells: cellsFor((i) => i.finalScore, () => false),
  };

  // Top idea: strict unique max of the stored final score — a tie selects
  // nobody (the board never picks a winner out of nowhere).
  let topId: string | null = null;
  let topValue = -Infinity;
  let tie = false;
  ideas.forEach((idea) => {
    if (idea.finalScore > topValue) {
      topValue = idea.finalScore;
      topId = idea.id;
      tie = false;
    } else if (idea.finalScore === topValue) {
      tie = true;
    }
  });
  if (tie) topId = null;

  const topTitle = tie
    ? null
    : ideas.find((i) => i.id === topId)?.title ?? null;
  const advisory = tie
    ? `امتیاز نهایی این ایده‌ها برابر است — مقایسه‌گر عمداً برنده‌ای انتخاب نمی‌کند؛ با شواهد بیشتر تصمیم بگیرید. ${ADVISORY_TAIL}`
    : `بر پایهٔ امتیاز نهایی، «${topTitle}» بالاترین امتیاز را دارد؛ با این حال این فقط رتبه‌بندی اعداد ثبت‌شده است نه حکم نهایی. ${ADVISORY_TAIL}`;

  return {
    columns: ideas.map((i) => ({ id: i.id, title: i.title, finalScore: i.finalScore })),
    rows,
    finalRow,
    topId,
    tie,
    advisory,
  };
}

/**
 * Parse the stored unknownCriteria JSON defensively — a corrupt row degrades
 * to an empty list (no unknowns claimed), never a guess.
 */
export function parseUnknownCriteria(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((x): x is string => typeof x === "string");
  } catch {
    return [];
  }
}
