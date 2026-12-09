/**
 * Score-boost planner (decision #40) — the deterministic «چطور ۶۵٪ را به ۸۲٪
 * برسانم» engine behind «هوشمندی ایده‌ها». Pure arithmetic over the SAME
 * weights as the scoring engine v2 (final = Σ score×weight / 100), so the
 * plan is verifiable by the user: for a target score it computes the exact
 * per-criterion raise needed, cheapest-first, capped at 100.
 *
 * Determinism is the honesty feature: the math never lies and never depends
 * on the model. The AI layer only annotates each step with a concrete,
 * this-week action (the endpoint marks that part as advisory).
 */

import type { CriterionScores } from "@/components/shared/api-types";

/** Mirrors src/modules/scoring/engine.ts — weights sum exactly 100. */
export const BOOST_CRITERIA = [
  { key: "revenue", weight: 20, label: "پتانسیل درآمد" },
  { key: "problemIntensity", weight: 15, label: "شدت مسئله" },
  { key: "technicalFeasibility", weight: 15, label: "امکان اجرای فنی" },
  { key: "lowCapital", weight: 15, label: "نیاز به سرمایه کم" },
  { key: "automation", weight: 10, label: "قابلیت خودکارسازی" },
  { key: "customerReach", weight: 10, label: "سهولت دسترسی به مشتری" },
  { key: "testSpeed", weight: 10, label: "سرعت آزمون" },
  { key: "competitiveEdge", weight: 5, label: "مزیت رقابتی" },
] as const satisfies readonly { key: keyof CriterionScores; weight: number; label: string }[];

export function computeFinalScore(scores: CriterionScores): number {
  const weighted = BOOST_CRITERIA.reduce(
    (sum, c) => sum + (scores[c.key] ?? 0) * c.weight,
    0
  );
  return Math.round((weighted / 100) * 10) / 10;
}

export interface BoostStep {
  key: keyof CriterionScores;
  label: string;
  weight: number;
  /** Current score of the criterion. */
  from: number;
  /** Score the plan needs this criterion to reach. */
  to: number;
  /** Same raise rounded UP to the UI slider step (5) — immediately actionable. */
  sliderTo: number;
  /** Absolute raise this step contributes to the FINAL score (points). */
  finalGain: number;
}

export interface BoostPlan {
  current: number;
  target: number;
  /** target − current (0 when already at/above target). */
  gap: number;
  /** Whether the target is reachable with the sliders at all. */
  reachable: boolean;
  /** Max achievable final score right now (all criteria at 100). */
  ceiling: number;
  steps: BoostStep[];
}

/**
 * Greedy plan: rank criteria by weight×headroom (the most leverage per unit
 * of raise), then raise in that order just enough to close the gap. The
 * same criterion may be raised in multiple ranked passes — merged here.
 */
export function buildBoostPlan(
  scores: CriterionScores,
  target: number
): BoostPlan {
  const clampedTarget = Math.min(100, Math.max(0, Math.round(target)));
  const current = computeFinalScore(scores);
  const ceiling =
    Math.round(
      (BOOST_CRITERIA.reduce((sum, c) => sum + 100 * c.weight, 0) / 100) * 10
    ) / 10;
  const gapRaw = Math.max(0, clampedTarget - current);
  const gap = Math.round(gapRaw * 10) / 10;

  // Per-criterion remaining headroom in FINAL-score points = weight × (100 − s)/100.
  const remaining = new Map<keyof CriterionScores, number>(
    BOOST_CRITERIA.map((c) => [c.key, (c.weight * (100 - (scores[c.key] ?? 0))) / 100])
  );

  let needed = gapRaw; // final-score points still to distribute
  const rounds: Array<{ key: keyof CriterionScores; gain: number }> = [];

  while (needed > 0.0001) {
    // Best remaining lever this round = highest headroom × weight ordering.
    const candidates = [...remaining.entries()]
      .filter(([, v]) => v > 0.0001)
      .sort((a, b) => b[1] - a[1]);
    if (candidates.length === 0) break;
    const [key, headroom] = candidates[0];
    const gain = Math.min(headroom, needed);
    rounds.push({ key, gain });
    remaining.set(key, headroom - gain);
    needed -= gain;
  }

  // Merge rounds per criterion: to = from + Σ(rounds' score delta).
  const gains = new Map<keyof CriterionScores, number>();
  for (const r of rounds) gains.set(r.key, (gains.get(r.key) ?? 0) + r.gain);

  // One step per touched criterion, ordered by its finalGain (bigger first).
  // `to` and `finalGain` stay EXACT (unrounded) so Σ finalGain always equals
  // the gap — the verifiable arithmetic is never drifted by display rounding;
  // the UI rounds only for presentation, `sliderTo` is the actionable 5-step.
  const steps: BoostStep[] = [...gains.entries()]
    .map(([key, rawGain]) => {
      const def = BOOST_CRITERIA.find((c) => c.key === key)!;
      const from = scores[key] ?? 0;
      // Convert the final-score gain back into a criterion-score raise:
      // Δscore = finalGain × 100 / weight.
      const deltaScore = Math.min(100 - from, (rawGain * 100) / def.weight);
      const to = from + deltaScore;
      const sliderTo = Math.min(100, Math.ceil(to / 5) * 5);
      return {
        key,
        label: def.label,
        weight: def.weight,
        from,
        to,
        sliderTo,
        finalGain: rawGain,
      };
    })
    .sort((a, b) => b.finalGain - a.finalGain);

  return {
    current,
    target: clampedTarget,
    gap,
    reachable: current + gap <= ceiling + 0.05,
    ceiling,
    steps,
  };
}
