/**
 * Unit — the Failure Intelligence pattern engine (pure, no I/O).
 *
 * The contract: every pattern fires ONLY when its real numbers support it,
 * every pattern carries evidence + one actionable recommendation, and an
 * account with nothing wrong gets the honest HEALTHY info — never
 * manufactured insight. Severity ordering is HIGH → MEDIUM → LOW → INFO.
 */
import { describe, expect, it } from "vitest";
import {
  deriveFailurePatterns,
  type FailureAggregates,
} from "@/modules/execution/failure-intelligence";

function base(overrides: Partial<FailureAggregates> = {}): FailureAggregates {
  return {
    windowDays: 30,
    from: "2026-11-24",
    today: "2026-12-23",
    // P2-W8: the default synthetic account is ALIVE (real markers inside the
    // window) — the legacy rules' tests must keep their meaning. The silence
    // ledger has its own dedicated contract tests (momentum-patterns.test.ts).
    momentum: {
      donePlanItems: 30,
      timeEntries: 12,
      completedTasks: 8,
      markers: 50,
      lastActivityAt: "2026-12-23T08:00:00.000Z",
      silenceDays: 0,
      accountAgeDays: 120,
      switchingDays: 0,
      touchDays: 10,
      scope: null,
      smallestOpenTask: null,
    },
    plans: { daysWithPlan: 12, restDays: 1, planned: 40, done: 30, missed: 10, missRate: 0.25 },
    bySource: {
      SYSTEM: { planned: 30, done: 25, missed: 5 },
      USER: { planned: 10, done: 5, missed: 5 },
    },
    chronicMissedTasks: [],
    tasks: { total: 20, blocked: 0, cancelled: 1, overdue: 0 },
    agent: { rejected: 0, executed: 4, pending: 1, pendingStale: 0 },
    attempts: { failed: 0, topCategories: [] },
    trend: { firstHalfMissRate: 0.2, secondHalfMissRate: 0.3, direction: "STABLE" },
    ...overrides,
  };
}

describe("deriveFailurePatterns — the honest empty state", () => {
  it("a clean account gets exactly one HEALTHY INFO pattern, never manufactured insight", () => {
    const patterns = deriveFailurePatterns(base());
    expect(patterns).toHaveLength(1);
    expect(patterns[0].id).toBe("HEALTHY");
    expect(patterns[0].severity).toBe("INFO");
    expect(patterns[0].evidence).toContain("0");
    expect(patterns[0].recommendation.length).toBeGreaterThan(10);
  });
});

describe("deriveFailurePatterns — each rule fires on its own evidence", () => {
  it("MISS_RATE_HIGH: half of a real workload missed", () => {
    const p = deriveFailurePatterns(
      base({ plans: { daysWithPlan: 10, restDays: 0, planned: 20, done: 9, missed: 11, missRate: 0.55 } })
    );
    expect(p[0].id).toBe("MISS_RATE_HIGH");
    expect(p[0].severity).toBe("HIGH");
    expect(p[0].evidence).toContain("11");
  });

  it("MISS_RATE_HIGH does NOT fire below the threshold or on tiny samples", () => {
    expect(
      deriveFailurePatterns(base({ plans: { daysWithPlan: 6, restDays: 0, planned: 20, done: 12, missed: 8, missRate: 0.4 } })).find(
        (x) => x.id === "MISS_RATE_HIGH"
      )
    ).toBeUndefined();
    expect(
      deriveFailurePatterns(base({ plans: { daysWithPlan: 2, restDays: 0, planned: 4, done: 1, missed: 3, missRate: 0.75 } })).find(
        (x) => x.id === "MISS_RATE_HIGH"
      )
    ).toBeUndefined();
  });

  it("SYSTEM_OVERCOMMIT: engine items fail far more than user items", () => {
    const p = deriveFailurePatterns(
      base({
        plans: { daysWithPlan: 10, restDays: 0, planned: 24, done: 8, missed: 16, missRate: 0.67 },
        bySource: {
          SYSTEM: { planned: 20, done: 6, missed: 14 },
          USER: { planned: 4, done: 3, missed: 1 },
        },
      })
    );
    expect(p.some((x) => x.id === "SYSTEM_OVERCOMMIT")).toBe(true);
  });

  it("CHRONIC_AVOIDED_TASK: the same task planned 3+ days, never done once", () => {
    const p = deriveFailurePatterns(
      base({
        chronicMissedTasks: [{ taskId: "t1", title: "کار همیشگی", missedDays: 4, doneCount: 0 }],
      })
    );
    const found = p.find((x) => x.id === "CHRONIC_AVOIDED_TASK");
    expect(found).toBeTruthy();
    expect(found!.severity).toBe("HIGH");
    expect(found!.evidence).toContain("کار همیشگی");
    // A task that was done at least once is NOT chronic — the evidence forbids it.
    expect(
      deriveFailurePatterns(
        base({ chronicMissedTasks: [{ taskId: "t1", title: "کار نیمه‌تمام", missedDays: 4, doneCount: 1 }] })
      ).find((x) => x.id === "CHRONIC_AVOIDED_TASK")
    ).toBeUndefined();
  });

  it("BLOCKED_AGING and OVERDUE_BACKLOG fire at their thresholds", () => {
    const p = deriveFailurePatterns(base({ tasks: { total: 30, blocked: 3, cancelled: 0, overdue: 5 } }));
    expect(p.some((x) => x.id === "BLOCKED_AGING" && x.severity === "MEDIUM")).toBe(true);
    expect(p.some((x) => x.id === "OVERDUE_BACKLOG" && x.severity === "HIGH")).toBe(true);
    expect(
      deriveFailurePatterns(base({ tasks: { total: 10, blocked: 2, cancelled: 0, overdue: 4 } })).some(
        (x) => x.id === "BLOCKED_AGING" || x.id === "OVERDUE_BACKLOG"
      )
    ).toBe(false);
  });

  it("AGENT_REJECTED_STREAK: rejections outnumber executions", () => {
    expect(
      deriveFailurePatterns(base({ agent: { rejected: 4, executed: 1, pending: 0, pendingStale: 0 } })).some(
        (x) => x.id === "AGENT_REJECTED_STREAK"
      )
    ).toBe(true);
    // More executions than rejections → the agent is working, no pattern.
    expect(
      deriveFailurePatterns(base({ agent: { rejected: 3, executed: 5, pending: 0, pendingStale: 0 } })).some(
        (x) => x.id === "AGENT_REJECTED_STREAK"
      )
    ).toBe(false);
  });

  it("STALE_PENDING_ACTIONS fires on two-week-old pending rows", () => {
    expect(
      deriveFailurePatterns(base({ agent: { rejected: 0, executed: 0, pending: 3, pendingStale: 2 } })).some(
        (x) => x.id === "STALE_PENDING_ACTIONS" && x.severity === "LOW"
      )
    ).toBe(true);
  });

  it("REST_AVOIDANCE: 40%+ rest days across a real plan streak", () => {
    expect(
      deriveFailurePatterns(
        base({ plans: { daysWithPlan: 10, restDays: 4, planned: 12, done: 10, missed: 2, missRate: 0.17 } })
      ).some((x) => x.id === "REST_AVOIDANCE")
    ).toBe(true);
    // One rest day in ten is honest rest, not avoidance.
    expect(
      deriveFailurePatterns(
        base({ plans: { daysWithPlan: 10, restDays: 1, planned: 30, done: 27, missed: 3, missRate: 0.1 } })
      ).some((x) => x.id === "REST_AVOIDANCE")
    ).toBe(false);
  });

  it("TREND_WORSENING: a 15pt miss-rate jump between halves", () => {
    const p = deriveFailurePatterns(
      base({
        plans: { daysWithPlan: 14, restDays: 0, planned: 50, done: 25, missed: 25, missRate: 0.5 },
        trend: { firstHalfMissRate: 0.2, secondHalfMissRate: 0.45, direction: "WORSENING" },
      })
    );
    expect(p.some((x) => x.id === "TREND_WORSENING" && x.severity === "HIGH")).toBe(true);
    // The engine said STABLE → the worsening rule never overrides it.
    expect(
      deriveFailurePatterns(base({ trend: { firstHalfMissRate: 0.2, secondHalfMissRate: 0.6, direction: "STABLE" } })).some(
        (x) => x.id === "TREND_WORSENING"
      )
    ).toBe(false);
  });

  it("STRATEGY_FAILURE_DOMINANT: 3+ failed attempts with a leading category", () => {
    const p = deriveFailurePatterns(
      base({
        attempts: { failed: 4, topCategories: [{ category: "PLANNING_ERROR", label: "خطای برنامه‌ریزی", count: 3 }] },
      })
    );
    const found = p.find((x) => x.id === "STRATEGY_FAILURE_DOMINANT");
    expect(found).toBeTruthy();
    expect(found!.evidence).toContain("خطای برنامه‌ریزی");
  });
});

describe("deriveFailurePatterns — ordering and shape", () => {
  it("HIGH patterns always sort before MEDIUM/LOW", () => {
    const p = deriveFailurePatterns(
      base({
        plans: { daysWithPlan: 10, restDays: 0, planned: 20, done: 9, missed: 11, missRate: 0.55 },
        tasks: { total: 30, blocked: 4, cancelled: 0, overdue: 6 },
        agent: { rejected: 0, executed: 0, pending: 2, pendingStale: 2 },
        trend: { firstHalfMissRate: 0.3, secondHalfMissRate: 0.2, direction: "IMPROVING" },
      })
    );
    const order = { HIGH: 0, MEDIUM: 1, LOW: 2, INFO: 3 } as const;
    const ranks = p.map((x) => order[x.severity]);
    expect([...ranks].sort((a, b) => a - b)).toEqual(ranks);
    expect(p[0].severity).toBe("HIGH");
  });

  it("every pattern carries non-empty evidence and a recommendation", () => {
    const p = deriveFailurePatterns(
      base({
        plans: { daysWithPlan: 10, restDays: 0, planned: 20, done: 9, missed: 11, missRate: 0.55 },
        tasks: { total: 30, blocked: 4, cancelled: 0, overdue: 6 },
      })
    );
    for (const pattern of p) {
      expect(pattern.title.length).toBeGreaterThan(5);
      expect(pattern.evidence.length).toBeGreaterThan(10);
      expect(pattern.recommendation.length).toBeGreaterThan(10);
    }
  });
});
