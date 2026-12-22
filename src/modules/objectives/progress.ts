/**
 * OKR progress derivation (wave 0.27.0-B) — PURE math, no I/O.
 *
 * The house honesty rules apply verbatim:
 *  - progress is DERIVED from the user's real start/target/current values,
 *    never invented and never user-settable directly;
 *  - a key result with a zero span (target == start) is NOT measurable — the
 *    honest answer is null, not a fabricated 0 or 100;
 *  - an objective whose key results carry no measurable value yet is an
 *    honest null too (an empty objective is not "0% done" — nothing has been
 *    committed to measure);
 *  - DOWN-direction key results (less is better: errors, costs) normalize the
 *    same way, starting at 0 when current == start.
 * Both directions clamp to [0, 100]: overshoot displays as reached, the raw
 * numbers stay on the row for the user's own eyes.
 */

export interface KeyResultLike {
  startValue: number;
  targetValue: number;
  currentValue: number;
  direction: string; // UP | DOWN
  status: string; // OPEN | HIT | MISSED | DROPPED
}

const clampPercent = (value: number): number =>
  Math.max(0, Math.min(100, Math.round(value)));

export function keyResultProgressPercent(kr: KeyResultLike): number | null {
  // A dropped key result measures nothing anymore.
  if (kr.status === "DROPPED") return null;
  if (kr.direction === "DOWN") {
    const span = kr.startValue - kr.targetValue;
    if (span <= 0) return null; // zero or inverted span — not measurable
    const done = kr.startValue - kr.currentValue;
    return clampPercent((done / span) * 100);
  }
  const span = kr.targetValue - kr.startValue;
  if (span <= 0) return null;
  const done = kr.currentValue - kr.startValue;
  return clampPercent((done / span) * 100);
}

/**
 * Objective progress = the mean of its MEASURABLE key results. Nulls are
 * skipped (a not-yet-measurable KR neither drags the average down nor fakes
 * it up); with no measurable key result at all the honest answer is null.
 */
export function objectiveProgressPercent(krs: KeyResultLike[]): number | null {
  const values = krs
    .map((kr) => keyResultProgressPercent(kr))
    .filter((v): v is number => v !== null);
  if (values.length === 0) return null;
  return Math.round(values.reduce((a, b) => a + b, 0) / values.length);
}
