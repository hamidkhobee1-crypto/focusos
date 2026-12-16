/**
 * Unit tests — idea scoring engine v2 (8 criteria + 3 independent scores +
 * deterministic buckets + v1→v2 migration).
 */
import { describe, expect, it } from "vitest";
import {
  ATTRACTIVENESS_KEYS,
  ATTRACTIVENESS_MIX,
  classifyBucket,
  computeAttractiveness,
  computeFinalScore,
  computeIndependentScores,
  CRITERIA,
  HIGH_RISK_RULE,
  isHighRiskState,
  migrateSixToEight,
  scoreTier,
  ScoreValidationError,
  type CriterionScores,
} from "@/modules/scoring/engine";

const full: CriterionScores = {
  revenue: 80,
  problemIntensity: 80,
  technicalFeasibility: 80,
  lowCapital: 80,
  automation: 80,
  customerReach: 80,
  testSpeed: 80,
  competitiveEdge: 80,
};

const zero: CriterionScores = {
  revenue: 0,
  problemIntensity: 0,
  technicalFeasibility: 0,
  lowCapital: 0,
  automation: 0,
  customerReach: 0,
  testSpeed: 0,
  competitiveEdge: 0,
};

describe("scoring engine v2", () => {
  it("weights sum to exactly 100 across 8 criteria", () => {
    expect(CRITERIA).toHaveLength(8);
    expect(CRITERIA.reduce((s, c) => s + c.weight, 0)).toBe(100);
  });

  it("weights match the spec (20/15/15/15/10/10/10/5)", () => {
    const weights = Object.fromEntries(CRITERIA.map((c) => [c.key, c.weight]));
    expect(weights).toEqual({
      revenue: 20,
      problemIntensity: 15,
      technicalFeasibility: 15,
      lowCapital: 15,
      automation: 10,
      customerReach: 10,
      testSpeed: 10,
      competitiveEdge: 5,
    });
  });

  it("uniform scores map to the same final score", () => {
    expect(computeFinalScore(full).finalScore).toBe(80);
  });

  it("computes the weighted average exactly", () => {
    // 60*20 + 70*15 + 100*15 + 40*15 + 0*10 + 50*10 + 90*10 + 100*5
    // = 1200 + 1050 + 1500 + 600 + 0 + 500 + 900 + 500 = 6250 → 62.5
    const scores: CriterionScores = { ...full, revenue: 60, problemIntensity: 70, technicalFeasibility: 100, lowCapital: 40, automation: 0, customerReach: 50, testSpeed: 90, competitiveEdge: 100 };
    const r = computeFinalScore(scores);
    expect(r.finalScore).toBe(62.5);
    expect(r.breakdown).toHaveLength(8);
    expect(r.breakdown[0]).toMatchObject({ key: "revenue", contribution: 1200, unknown: false });
  });

  it("unknown criteria count as neutral 50 in finalScore and are flagged", () => {
    const r = computeFinalScore({ ...full, revenue: 0, problemIntensity: 0 }, ["problemIntensity", "competitiveEdge"]);
    // 0*20 + 50*15 + 80*15 + 80*15 + 80*10 + 80*10 + 80*10 + 50*5
    // = 0 + 750 + 1200 + 1200 + 800 + 800 + 800 + 250 = 5800 → 58
    expect(r.finalScore).toBe(58);
    expect(r.breakdown.find((b) => b.key === "problemIntensity")).toMatchObject({ unknown: true, contribution: 750 });
    expect(r.breakdown.find((b) => b.key === "revenue")).toMatchObject({ unknown: false, contribution: 0 });
  });

  it("handles extremes 0 and 100", () => {
    expect(computeFinalScore(zero).finalScore).toBe(0);
    expect(computeFinalScore(full).finalScore).toBe(80);
    expect(computeFinalScore({ ...full, revenue: 100, problemIntensity: 100, technicalFeasibility: 100, lowCapital: 100, automation: 100, customerReach: 100, testSpeed: 100, competitiveEdge: 100 }).finalScore).toBe(100);
  });

  it("rejects out-of-range and non-integer scores", () => {
    expect(() => computeFinalScore({ ...zero, revenue: 101 })).toThrow(ScoreValidationError);
    expect(() => computeFinalScore({ ...zero, revenue: -1 })).toThrow(ScoreValidationError);
    expect(() => computeFinalScore({ ...zero, revenue: 12.5 })).toThrow(ScoreValidationError);
  });

  it("tiers are deterministic", () => {
    expect(scoreTier(70).tone).toBe("good");
    expect(scoreTier(50).tone).toBe("ok");
    expect(scoreTier(10).tone).toBe("weak");
  });
});

describe("independent scores", () => {
  it("attractiveness is the documented market-side mix", () => {
    const scores: CriterionScores = { ...full, revenue: 100, problemIntensity: 100, customerReach: 50, competitiveEdge: 0 };
    // 100*0.4 + 100*0.3 + 50*0.2 + 0*0.1 = 80
    const ind = computeIndependentScores(scores, {
      researchLinkCount: 0,
      experimentResult: "NONE",
      evidenceCount: 0,
      confirmedFieldCount: 0,
      source: "AI",
    });
    expect(ind.attractiveness).toBe(80);
  });

  it("profileFit is the documented fit mix", () => {
    const scores: CriterionScores = { ...full, technicalFeasibility: 100, lowCapital: 100, testSpeed: 0, automation: 0 };
    // 100*0.3 + 100*0.25 + 0*0.25 + 0*0.2 = 55
    const ind = computeIndependentScores(scores, {
      researchLinkCount: 0,
      experimentResult: "NONE",
      evidenceCount: 0,
      confirmedFieldCount: 0,
      source: "AI",
    });
    expect(ind.profileFit).toBe(55);
  });

  it("unknown criteria are excluded and weights renormalized", () => {
    const scores: CriterionScores = { ...full, revenue: 100, problemIntensity: 100, customerReach: 50, competitiveEdge: 0 };
    // competitiveEdge unknown → (100*0.4 + 100*0.3 + 50*0.2) / 0.9 = 80/0.9 = 88.9
    const ind = computeIndependentScores(
      scores,
      { researchLinkCount: 0, experimentResult: "NONE", evidenceCount: 0, confirmedFieldCount: 0, source: "AI" },
      ["competitiveEdge"]
    );
    expect(ind.attractiveness).toBe(88.9);
  });

  it("evidence score grows only with real recorded evidence", () => {
    const base = { researchLinkCount: 0, experimentResult: "NONE" as const, evidenceCount: 0, confirmedFieldCount: 0, source: "AI" };
    expect(computeIndependentScores(full, base).evidence).toBe(0);
    expect(computeIndependentScores(full, { ...base, researchLinkCount: 2 }).evidence).toBe(30);
    // 30 links + 25 validated + 20+5 evidence items + 15 confirmed = 95, +10 MANUAL capped at 100.
    expect(
      computeIndependentScores(full, { ...base, researchLinkCount: 2, experimentResult: "VALIDATED", evidenceCount: 3, confirmedFieldCount: 3, source: "MANUAL" }).evidence
    ).toBe(100);
    // AI analysis is never evidence: source "AI" adds nothing.
    expect(
      computeIndependentScores(full, { ...base, researchLinkCount: 2, experimentResult: "VALIDATED", evidenceCount: 3, confirmedFieldCount: 3, source: "AI" }).evidence
    ).toBe(95);
  });
});

describe("idea buckets", () => {
  const evidenceCtx = { researchLinkCount: 0, experimentResult: "NONE" as const, evidenceCount: 0, confirmedFieldCount: 0, source: "AI" };

  it("archived ideas always land in ARCHIVED", () => {
    const r = classifyBucket({ status: "ARCHIVED", attractiveness: 90, profileFit: 90, evidence: 90 });
    expect(r.bucket).toBe("ARCHIVED");
  });

  it("high lexical overlap → MERGE_CANDIDATE", () => {
    const r = classifyBucket({ status: "BACKLOG", attractiveness: 70, profileFit: 70, evidence: 50, topSimilarity: 0.65 });
    expect(r.bucket).toBe("MERGE_CANDIDATE");
  });

  it("attractive but evidence-free → HIGH_RISK", () => {
    const r = classifyBucket({ status: "BACKLOG", attractiveness: 70, profileFit: 70, evidence: 20 });
    expect(r.bucket).toBe("HIGH_RISK");
    expect(r.reason).toContain("شواهد");
  });

  it("strong fit + attraction + evidence → EXECUTE_FIRST", () => {
    const ind = computeIndependentScores(full, { ...evidenceCtx, researchLinkCount: 2, confirmedFieldCount: 3, source: "MANUAL" });
    const r = classifyBucket({ status: "BACKLOG", ...ind });
    expect(r.bucket).toBe("EXECUTE_FIRST");
  });

  it("attractive but poor fit → FUTURE_FIT", () => {
    const r = classifyBucket({ status: "BACKLOG", attractiveness: 70, profileFit: 40, evidence: 50 });
    expect(r.bucket).toBe("FUTURE_FIT");
  });

  it("everything else → NEEDS_RESEARCH", () => {
    const r = classifyBucket({ status: "BACKLOG", attractiveness: 40, profileFit: 40, evidence: 30 });
    expect(r.bucket).toBe("NEEDS_RESEARCH");
  });
});

describe("wave #77 — the HIGH_RISK rule as one shared predicate", () => {
  it("pins the documented thresholds so UI and classifier can never drift", () => {
    expect(HIGH_RISK_RULE.attractivenessMin).toBe(65);
    expect(HIGH_RISK_RULE.evidenceMax).toBe(25);
  });

  it("isHighRiskState: exact boundary arithmetic", () => {
    expect(isHighRiskState(65, 25)).toBe(true); // both edges inclusive/exclusive as documented
    expect(isHighRiskState(100, 0)).toBe(true);
    expect(isHighRiskState(64, 25)).toBe(false); // attractiveness just under
    expect(isHighRiskState(65, 26)).toBe(false); // evidence just above
    expect(isHighRiskState(90, 40)).toBe(false); // real evidence backs the appeal
    expect(isHighRiskState(10, 0)).toBe(false); // low appeal is not this risk
  });

  it("classifyBucket uses the same predicate (refactor keeps one source of truth)", () => {
    expect(classifyBucket({ status: "BACKLOG", attractiveness: 65, profileFit: 50, evidence: 25 }).bucket).toBe("HIGH_RISK");
    expect(classifyBucket({ status: "BACKLOG", attractiveness: 65, profileFit: 50, evidence: 26 }).bucket).not.toBe("HIGH_RISK");
  });

  it("computeAttractiveness matches the exported mix with exact math", () => {
    expect(ATTRACTIVENESS_MIX.map(([k]) => k)).toEqual(["revenue", "problemIntensity", "customerReach", "competitiveEdge"]);
    expect(ATTRACTIVENESS_KEYS).toEqual(["revenue", "problemIntensity", "customerReach", "competitiveEdge"]);
    const scores: CriterionScores = { revenue: 100, problemIntensity: 50, technicalFeasibility: 0, lowCapital: 0, automation: 0, customerReach: 50, testSpeed: 0, competitiveEdge: 50 };
    // (100×0.4 + 50×0.3 + 50×0.2 + 50×0.1) = 40+15+10+5 = 70
    expect(computeAttractiveness(scores)).toBe(70);
  });

  it("computeAttractiveness renormalizes when a criterion is unknown", () => {
    const scores: CriterionScores = { revenue: 100, problemIntensity: 0, technicalFeasibility: 90, lowCapital: 90, automation: 90, customerReach: 0, testSpeed: 90, competitiveEdge: 0 };
    // revenue unknown → (0×0.3 + 0×0.2 + 0×0.1)/(0.3+0.2+0.1) = 0
    expect(computeAttractiveness(scores, ["revenue"])).toBe(0);
    // revenue known, problemIntensity+competitiveEdge unknown → (100×0.4)/(0.4+0.2) ≈ 66.7
    const s2: CriterionScores = { ...scores, revenue: 100 };
    expect(computeAttractiveness(s2, ["problemIntensity", "competitiveEdge"])).toBe(66.7);
  });
});

describe("v1 → v2 migration", () => {
  it("maps legacy keys and flags never-assessed criteria", () => {
    const m = migrateSixToEight({ revenue: 60, feasibility: 70, capital: 40, automation: 0, customerReach: 50, speed: 90 });
    expect(m.scores).toEqual({
      revenue: 60,
      problemIntensity: 50,
      technicalFeasibility: 70,
      lowCapital: 40,
      automation: 0,
      customerReach: 50,
      testSpeed: 90,
      competitiveEdge: 50,
    });
    expect(m.unknownCriteria).toEqual(["problemIntensity", "competitiveEdge"]);
  });
});
