/**
 * Unit — Failure Intelligence feeding the daily suggest engine (wave 0.27.1).
 *
 * The contract: feedback is OPTIONAL — without it the engine behaves exactly
 * as the classic policy (all pre-existing tests stay untouched and green).
 * With it:
 *  - a chronic avoided task (planned 3+ past days, done zero times) comes
 *    back as a SMALL SLICE (max 15 minutes) with its real history attached
 *    and a +8 nudge — never silently dropped, never full-size again;
 *  - a high past-window miss rate shrinks the EFFECTIVE fill target (the
 *    declared capacity is never rewritten), and every suggestion generated
 *    under the haircut carries the honest reason why.
 */
import { describe, expect, it } from "vitest";
import {
  suggestDailyTasks,
  type SuggestionTask,
  type FailureFeedback,
} from "@/modules/execution/daily-suggest";
import { capacityScaleFor } from "@/modules/execution/failure-intelligence";

function task(overrides: Partial<SuggestionTask> = {}): SuggestionTask {
  return {
    id: "t1",
    title: "کار آزمون",
    priority: "MEDIUM",
    status: "TODO",
    estimatedMinutes: 60,
    dueDate: null,
    milestoneDueDate: null,
    dependentsCount: 0,
    ...overrides,
  };
}

describe("capacityScaleFor — the pure haircut policy", () => {
  it("a thin ledger (< 8 items) is never a pattern — scale stays 1", () => {
    expect(capacityScaleFor(0.9, 7)).toBe(1);
  });
  it("0.35+ miss rate on a real ledger → 0.85", () => {
    expect(capacityScaleFor(0.35, 20)).toBe(0.85);
  });
  it("0.50+ miss rate → 0.70", () => {
    expect(capacityScaleFor(0.63, 28)).toBe(0.7);
  });
  it("a healthy rate → 1.0 (classic behavior)", () => {
    expect(capacityScaleFor(0.2, 40)).toBe(1);
  });
});

describe("suggestDailyTasks — without feedback the classic policy is untouched", () => {
  it("no feedback → full-size slices, no haircut reasons", () => {
    const r = suggestDailyTasks({
      tasks: [task({ estimatedMinutes: 60, priority: "HIGH" })],
      capacityMinutes: 180,
      todayIso: "2026-12-23",
    });
    expect(r.suggestions[0].plannedMinutes).toBe(60);
    expect(r.suggestions[0].reasons.join(" ")).not.toContain("نرخ عدم انجام");
  });
});

describe("suggestDailyTasks — chronic avoided tasks", () => {
  const fb: FailureFeedback = { capacityScale: 1, missRate: 0.2, chronicTasks: { t1: 4 } };

  it("a chronic task comes back as a 15-minute slice with its history attached", () => {
    const r = suggestDailyTasks({
      tasks: [task({ estimatedMinutes: 60, priority: "HIGH" })],
      capacityMinutes: 180,
      todayIso: "2026-12-23",
      failureFeedback: fb,
    });
    expect(r.suggestions[0].plannedMinutes).toBe(15);
    expect(r.suggestions[0].reasons.join(" ")).toContain("در 4 روزِ گذشته");
    expect(r.suggestions[0].reasons.join(" ")).toContain("قطعهٔ کوچک");
  });

  it("the +8 nudge lifts a chronic MEDIUM task over a plain MEDIUM peer", () => {
    const r = suggestDailyTasks({
      tasks: [task({ id: "t1", title: "مزمن", estimatedMinutes: 60 }), task({ id: "t2", title: "عادی", estimatedMinutes: 30 })],
      capacityMinutes: 180,
      todayIso: "2026-12-23",
      failureFeedback: fb,
    });
    expect(r.suggestions[0].title).toBe("مزمن");
    expect(r.suggestions[0].score).toBeGreaterThan(r.suggestions[1].score);
  });

  it("a task NOT in the chronic map keeps its full estimate", () => {
    const r = suggestDailyTasks({
      tasks: [task({ id: "t2", estimatedMinutes: 90 })],
      capacityMinutes: 180,
      todayIso: "2026-12-23",
      failureFeedback: fb,
    });
    expect(r.suggestions[0].plannedMinutes).toBe(90);
    expect(r.suggestions[0].reasons.join(" ")).not.toContain("قطعهٔ کوچک");
  });
});

describe("suggestDailyTasks — the capacity haircut", () => {
  const fb: FailureFeedback = { capacityScale: 0.7, missRate: 0.63, chronicTasks: {} };

  it("the effective fill target shrinks (150min capacity → 105) and skips grow", () => {
    // Three 40-minute MEDIUM tasks: classic 150min capacity fits all three;
    // the 0.7-scaled 105min target fits only two.
    const tasks = [task({ id: "t1", estimatedMinutes: 40 }), task({ id: "t2", estimatedMinutes: 40 }), task({ id: "t3", estimatedMinutes: 40 })];
    const classic = suggestDailyTasks({ tasks, capacityMinutes: 150, todayIso: "2026-12-23" });
    const cut = suggestDailyTasks({ tasks, capacityMinutes: 150, todayIso: "2026-12-23", failureFeedback: fb });
    expect(classic.suggestions).toHaveLength(3);
    expect(cut.suggestions).toHaveLength(2);
    expect(cut.skippedDueToCapacity).toBeGreaterThan(classic.skippedDueToCapacity);
  });

  it("every suggestion generated under the haircut carries the honest reason", () => {
    const r = suggestDailyTasks({
      tasks: [task({ priority: "CRITICAL", estimatedMinutes: 30 })],
      capacityMinutes: 150,
      todayIso: "2026-12-23",
      failureFeedback: fb,
    });
    const joined = r.suggestions.map((s) => s.reasons.join(" ")).join(" | ");
    expect(joined).toContain("63٪");
    expect(joined).toContain("70٪");
  });

  it("the single most important task is still proposed even over the cut target", () => {
    const r = suggestDailyTasks({
      tasks: [task({ priority: "CRITICAL", estimatedMinutes: 120 })],
      capacityMinutes: 150,
      todayIso: "2026-12-23",
      failureFeedback: fb,
    });
    expect(r.suggestions).toHaveLength(1);
    expect(r.suggestions[0].plannedMinutes).toBe(120);
  });
});
