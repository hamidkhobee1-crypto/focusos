/**
 * Unit — OKR progress derivation (wave 0.27.0-B). Progress is DERIVED from
 * real user numbers and refuses to fake: zero span → null, no measurable KRs
 * → null, DOWN-direction normalizes the same honest way, clamps hold.
 */
import { describe, expect, it } from "vitest";
import { keyResultProgressPercent, objectiveProgressPercent } from "@/modules/objectives/progress";

const kr = (over: Partial<Parameters<typeof keyResultProgressPercent>[0]> = {}) => ({
  startValue: 0,
  targetValue: 100,
  currentValue: 0,
  direction: "UP",
  status: "OPEN",
  ...over,
});

describe("key result progress derivation", () => {
  it("UP: linear normalization with clamping at both ends", () => {
    expect(keyResultProgressPercent(kr({ currentValue: 25 }))).toBe(25);
    expect(keyResultProgressPercent(kr({ startValue: 10, targetValue: 110, currentValue: 60 }))).toBe(50);
    expect(keyResultProgressPercent(kr({ currentValue: 250 }))).toBe(100); // overshoot clamps
    expect(keyResultProgressPercent(kr({ currentValue: -20 }))).toBe(0); // undershoot clamps
  });

  it("zero span is NOT measurable — an honest null, never 0 or 100", () => {
    expect(keyResultProgressPercent(kr({ targetValue: 0 }))).toBeNull();
    expect(keyResultProgressPercent(kr({ startValue: 50, targetValue: 50, currentValue: 50 }))).toBeNull();
  });

  it("DOWN: less is better, normalized from the start value", () => {
    expect(keyResultProgressPercent(kr({ direction: "DOWN", startValue: 100, targetValue: 0, currentValue: 40 }))).toBe(60);
    expect(keyResultProgressPercent(kr({ direction: "DOWN", startValue: 100, targetValue: 0, currentValue: 120 }))).toBe(0);
    expect(keyResultProgressPercent(kr({ direction: "DOWN", startValue: 100, targetValue: 0, currentValue: -10 }))).toBe(100);
  });

  it("a DROPPED key result measures nothing", () => {
    expect(keyResultProgressPercent(kr({ status: "DROPPED", currentValue: 50 }))).toBeNull();
  });

  it("fractional values round to whole percent", () => {
    expect(keyResultProgressPercent(kr({ currentValue: 33.3 }))).toBe(33);
    expect(keyResultProgressPercent(kr({ currentValue: 66.6 }))).toBe(67);
  });
});

describe("objective progress rollup", () => {
  it("the mean of measurable KRs — nulls are skipped, never averaged as 0", () => {
    const measurable = kr({ currentValue: 50 }); // 50%
    const notMeasurable = kr({ targetValue: 0 }); // null
    const dropped = kr({ status: "DROPPED", currentValue: 100 }); // null
    expect(objectiveProgressPercent([measurable, notMeasurable, dropped])).toBe(50);
    expect(objectiveProgressPercent([kr({ currentValue: 25 }), kr({ currentValue: 75 })])).toBe(50);
  });

  it("no measurable KR at all → honest null (an empty objective is not 0% done)", () => {
    expect(objectiveProgressPercent([])).toBeNull();
    expect(objectiveProgressPercent([kr({ targetValue: 0 }), kr({ status: "DROPPED" })])).toBeNull();
  });
});
