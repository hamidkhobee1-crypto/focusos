/**
 * Unit tests — idea scoring engine.
 */
import { describe, expect, it } from "vitest";
import {
  CRITERIA,
  computeFinalScore,
  scoreTier,
  ScoreValidationError,
  type CriterionScores,
} from "@/modules/scoring/engine";

describe("scoring engine", () => {
  it("weights sum to exactly 100", () => {
    expect(CRITERIA.reduce((s, c) => s + c.weight, 0)).toBe(100);
  });

  it("uniform scores map to the same final score", () => {
    const scores: CriterionScores = { revenue: 80, feasibility: 80, capital: 80, automation: 80, customerReach: 80, speed: 80 };
    expect(computeFinalScore(scores).finalScore).toBe(80);
  });

  it("computes the weighted average exactly", () => {
    // 60*25 + 100*20 + 40*15 + 0*15 + 50*10 + 90*15 = 1500+2000+600+0+500+1350 = 5950 → 59.5
    const scores: CriterionScores = { revenue: 60, feasibility: 100, capital: 40, automation: 0, customerReach: 50, speed: 90 };
    const r = computeFinalScore(scores);
    expect(r.finalScore).toBe(59.5);
    expect(r.breakdown).toHaveLength(6);
    expect(r.breakdown[0]).toMatchObject({ key: "revenue", contribution: 1500 });
  });

  it("handles extremes 0 and 100", () => {
    const zero: CriterionScores = { revenue: 0, feasibility: 0, capital: 0, automation: 0, customerReach: 0, speed: 0 };
    const full: CriterionScores = { revenue: 100, feasibility: 100, capital: 100, automation: 100, customerReach: 100, speed: 100 };
    expect(computeFinalScore(zero).finalScore).toBe(0);
    expect(computeFinalScore(full).finalScore).toBe(100);
  });

  it("rejects out-of-range and non-integer scores", () => {
    expect(() => computeFinalScore({ revenue: 101, feasibility: 0, capital: 0, automation: 0, customerReach: 0, speed: 0 })).toThrow(ScoreValidationError);
    expect(() => computeFinalScore({ revenue: -1, feasibility: 0, capital: 0, automation: 0, customerReach: 0, speed: 0 })).toThrow(ScoreValidationError);
    expect(() => computeFinalScore({ revenue: 12.5, feasibility: 0, capital: 0, automation: 0, customerReach: 0, speed: 0 })).toThrow(ScoreValidationError);
  });

  it("tiers are deterministic", () => {
    expect(scoreTier(70).tone).toBe("good");
    expect(scoreTier(50).tone).toBe("ok");
    expect(scoreTier(10).tone).toBe("weak");
  });
});
