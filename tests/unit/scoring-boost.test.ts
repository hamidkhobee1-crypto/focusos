/**
 * Decision #40 — the deterministic score-boost planner. The plan is pure
 * arithmetic over the engine-v2 weights, so every test here is an exact
 * mathematical assertion the user can verify by hand.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  BOOST_CRITERIA,
  buildBoostPlan,
  computeFinalScore,
} from "@/modules/scoring/boost";
import type { CriterionScores } from "@/components/shared/api-types";

const uniform = (v: number): CriterionScores => ({
  revenue: v,
  problemIntensity: v,
  technicalFeasibility: v,
  lowCapital: v,
  automation: v,
  customerReach: v,
  testSpeed: v,
  competitiveEdge: v,
});

describe("computeFinalScore", () => {
  it("matches the engine-v2 weighted average", () => {
    // All criteria at 65 → final is exactly 65 (weights sum to 100).
    expect(computeFinalScore(uniform(65))).toBe(65);
    expect(computeFinalScore(uniform(0))).toBe(0);
    expect(computeFinalScore(uniform(100))).toBe(100);
  });

  it("weighs revenue (20%) more than competitiveEdge (5%)", () => {
    const scores = uniform(50);
    scores.revenue = 90;
    scores.competitiveEdge = 10;
    // Manual: (90×20 + 50×(15+15+15+10+10+10) + 10×5) / 100 = 56
    expect(computeFinalScore(scores)).toBe(56);
  });
});

describe("buildBoostPlan", () => {
  it("plans the exact gap for the 65 → 82 scenario", () => {
    const plan = buildBoostPlan(uniform(65), 82);
    expect(plan.current).toBe(65);
    expect(plan.target).toBe(82);
    expect(plan.gap).toBe(17);
    expect(plan.reachable).toBe(true);
    // Σ finalGain across steps must exactly equal the gap — the arithmetic is
    // never drifted by rounding (display rounds only in the UI layer).
    const totalGain = plan.steps.reduce((sum, s) => sum + s.finalGain, 0);
    expect(totalGain).toBeCloseTo(17, 5);
    // Heaviest-weighted criterion (revenue 20%) is raised first.
    expect(plan.steps[0].key).toBe("revenue");
    // Every step only raises (never lowers), and never beyond 100.
    for (const s of plan.steps) {
      expect(s.to).toBeGreaterThan(s.from);
      expect(s.sliderTo).toBeLessThanOrEqual(100);
      expect(s.sliderTo).toBeGreaterThanOrEqual(s.to);
    }
  });

  it("caps every raise at 100 (ceiling respected)", () => {
    const plan = buildBoostPlan(uniform(95), 100);
    for (const s of plan.steps) {
      expect(s.to).toBeLessThanOrEqual(100);
    }
    // 95 → 100 is achievable: ceiling is exactly 100.
    expect(plan.reachable).toBe(true);
    const projected =
      plan.steps.reduce((sum, s) => sum + (s.sliderTo * s.weight) / 100, 0);
    expect(Math.round(projected * 10) / 10).toBeGreaterThanOrEqual(plan.target);
  });

  it("returns an empty plan when the target is already met", () => {
    const plan = buildBoostPlan(uniform(70), 65);
    expect(plan.gap).toBe(0);
    expect(plan.steps).toHaveLength(0);
  });

  it("sliderTo is always a multiple of 5 (actionable with the UI sliders)", () => {
    const plan = buildBoostPlan(uniform(40), 90);
    for (const s of plan.steps) {
      expect(s.sliderTo % 5).toBe(0);
    }
  });

  it("keeps the engine-v2 weights (sum exactly 100)", () => {
    const sum = BOOST_CRITERIA.reduce((a, c) => a + c.weight, 0);
    expect(sum).toBe(100);
  });
});

describe("wave #77 — the intelligent risk-colored slider bar (page pins)", () => {
  const ROOT = resolve(__dirname, "../..");
  const page = readFileSync(resolve(ROOT, "src/app/(dashboard)/ideas/sections/scoring-section.tsx"), "utf8");
  const engine = readFileSync(resolve(ROOT, "src/modules/scoring/engine.ts"), "utf8");

  it("the page computes risk with the ENGINE math, never a parallel formula", () => {
    expect(page).toContain('from "@/modules/scoring/engine"');
    expect(page).toContain("computeAttractiveness(");
    expect(page).toContain("isHighRiskState(");
    // no hardcoded 65/25 in the page — the rule lives only in the engine
    expect(page).not.toContain(">= 65");
    expect(page).not.toContain("<= 25");
  });

  it("the four attractiveness sliders carry the intelligent risk color", () => {
    expect(page).toContain("ATTRACTIVENESS_KEYS.includes(c.key)");
    expect(page).toContain('riskTinted ? "accent-destructive" : "accent-primary"');
    expect(page).toContain('aria-invalid={riskTinted || undefined}');
    // label + value are tinted together with the bar
    expect(page).toContain('cn(riskTinted && "text-destructive")');
  });

  it("honest risk warnings speak in numbers, both live and projected", () => {
    expect(page).toContain("هشدار ریسک");
    expect(page).toContain("پرریسک");
    expect(page).toContain("projectedRisk");
    expect(page).toContain("projectedAttractiveness");
    expect(page).toContain("liveAttractiveness");
    // projected warning shows BEFORE apply, inside the plan box
    expect(page.indexOf("projectedRisk ? (")).toBeLessThan(page.indexOf('onClick={applyBoost}'));
  });

  it("risk is claimed only when evidence is actually known (no fabrication)", () => {
    expect(page).toContain("evidenceKnown");
  });

  it("the classifier still owns the rule — classifyBucket calls isHighRiskState", () => {
    expect(engine).toContain("if (isHighRiskState(input.attractiveness, input.evidence))");
    expect(engine).toContain("HIGH_RISK_RULE = { attractivenessMin: 65, evidenceMax: 25 }");
    // the old inline comparison is gone — single source of truth
    expect(engine).not.toContain("input.attractiveness >= 65");
  });
});
