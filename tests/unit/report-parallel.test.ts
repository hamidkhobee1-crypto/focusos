/**
 * Unit — wave #79: the distress-window restructure of buildReport after the
 * 2026-12-16 16:30:37 UTC production incident (Error 1102 «Worker exceeded
 * resource limits» on GET /dashboard, Ray a6af12db1e09a23e, inside a
 * documented Turso degradation window).
 *
 * What is pinned here:
 *   1. BEHAVIORAL PARALLELISM — with a tracking fake DB (every read delayed
 *      25ms) the independent reads of stage 2 run CONCURRENTLY: the observed
 *      max in-flight count is ≥10 (the old sequential code could only ever
 *      reach 1). The timezone-gating settings read still starts FIRST.
 *   2. OUTPUT UNCHANGED — the same fake data still produces the same report
 *      shape and numbers (execution progress, focus minutes, warnings,
 *      decision memory, finance honesty) — no field or honesty rule moved.
 *   3. SOURCE PINS — exactly ONE directly-awaited db read (the settings
 *      gate), exactly two Promise.all stages (independent + primary-
 *      dependent), and the settings read precedes the parallel stage. These
 *      lock the topology against a silent regression to the fifteen-step
 *      serial chain that multiplied one slow backend into a dead dashboard.
 */
import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const ROOT = resolve(__dirname, "../..");

const tracker = vi.hoisted(() => ({
  inFlight: 0,
  maxInFlight: 0,
  order: [] as string[],
}));

vi.mock("@/lib/db", () => {
  const READ_DELAY_MS = 25;
  const delay = () => new Promise<void>((r) => setTimeout(r, READ_DELAY_MS));
  const track = async <T>(label: string, value: T): Promise<T> => {
    tracker.order.push(`${label}:start`);
    tracker.inFlight += 1;
    if (tracker.inFlight > tracker.maxInFlight) tracker.maxInFlight = tracker.inFlight;
    await delay();
    tracker.inFlight -= 1;
    tracker.order.push(`${label}:end`);
    return value;
  };

  const taskTable = {
    groupBy: () =>
      track("task.groupBy", [
        { status: "TODO", _count: { _all: 2 } },
        { status: "DONE", _count: { _all: 1 } },
      ]),
    count: () => track("task.count", 1),
    findMany: () => track("task.findMany", [{ status: "DONE" }, { status: "TODO" }]),
    aggregate: () =>
      track("task.aggregate", { _sum: { estimatedMinutes: 60, actualMinutes: 30 } }),
  };

  const pauseRecordTable = {
    count: () => track("pauseRecord.count", 0),
    findMany: () => track("pauseRecord.findMany", []),
    // Wave #81 — the performance block's attribution read (honest zeros).
    groupBy: () => track("pauseRecord.groupBy", []),
  };

  const db = {
    userSettings: {
      findUnique: () => track("userSettings.findUnique", { timezone: "Asia/Tehran" }),
    },
    project: {
      findFirst: () =>
        track("project.findFirst", {
          id: "p1",
          title: "پروژهٔ اصلی",
          status: "ACTIVE",
          activatedAt: null,
          targetMetric: null,
        }),
    },
    task: taskTable,
    projectMilestone: { findMany: () => track("projectMilestone.findMany", []) },
    timeEntry: {
      aggregate: () => track("timeEntry.aggregate", { _sum: { minutes: 45 } }),
      // Wave #81 — weeklyConsistency's week rows (none on the fake).
      findMany: () => track("timeEntry.findMany", []),
    },
    idea: { count: () => track("idea.count", 2) },
    ideaScore: { count: () => track("ideaScore.count", 0) },
    decision: {
      count: () => track("decision.count", 1),
      findMany: () =>
        track("decision.findMany", [
          {
            id: "d1",
            title: "تصمیم",
            kind: "BUILD",
            expectedOutcome: "انتظار",
            actualOutcome: "واقعیت",
            evaluateAt: null,
          },
        ]),
    },
    financialTransaction: { findMany: () => track("financialTransaction.findMany", []) },
    // Wave #80 — the Recovery block reads (honest zeros on the fake).
    pauseRecord: pauseRecordTable,
    focusSession: { count: () => track("focusSession.count", 0) },
    // Wave #81 — the performance block's plan read (no plans on the fake).
    dailyPlan: { findMany: () => track("dailyPlan.findMany", []) },
  };
  return { db };
});

import { buildReport } from "@/modules/reports/summary";

describe("wave-79 buildReport parallel topology (tracking fake db)", () => {
  it("runs the independent reads CONCURRENTLY (max in-flight ≥ 10, serial chain would cap at 1)", async () => {
    tracker.inFlight = 0;
    tracker.maxInFlight = 0;
    tracker.order = [];
    await buildReport("user-79");
    expect(tracker.maxInFlight).toBeGreaterThanOrEqual(10);
  });

  it("still reads the timezone-gating settings FIRST (the one serial gate)", async () => {
    tracker.order = [];
    await buildReport("user-79");
    expect(tracker.order[0]).toBe("userSettings.findUnique:start");
  });

  it("keeps the report OUTPUT unchanged on the same fake data", async () => {
    const report = await buildReport("user-79");
    // execution — from the fake project + fake task rows (1 DONE of 2 → 50%)
    expect(report.execution.primaryProject?.id).toBe("p1");
    expect(report.execution.progressPercent).toBe(50);
    expect(report.execution.openTasks).toBe(2); // TODO count from the groupBy
    expect(report.execution.doneTasks).toBe(1);
    // time — from the fake aggregates
    expect(report.time.focusMinutesToday).toBe(45);
    expect(report.time.focusMinutesWeek).toBe(45);
    expect(report.time.estimatedMinutes).toBe(60);
    expect(report.time.actualMinutes).toBe(30);
    // warnings — the fake overdue count (1) surfaces the honest warning
    expect(report.warnings.some((w) => w.includes("وظیفه"))).toBe(true);
    // decision memory — honest counts, no fabricated accuracy
    expect(report.decisionMemory.openCount).toBe(1);
    expect(report.decisionMemory.latestEvaluated).toHaveLength(1);
    // finance — zero transactions stays all-zeros, never a fake success
    expect(report.finance.hasTransactions).toBe(false);
    // ideas
    expect(report.ideas.backlog).toBe(2);
    expect(report.timezone).toBe("Asia/Tehran");
    // Wave #81 — the performance block on the same fake data: honest zeros
    // and nulls (no entries → 0 active days; no plans → null rate; no pause
    // rows → all-zero attribution; the fake aggregates give prev=45/1/0 so
    // the deltas are real absolute numbers, never percentages).
    expect(report.performance.weeklyConsistency.activeDays).toBe(0);
    expect(report.performance.weeklyConsistency.daysElapsed).toBeGreaterThanOrEqual(1);
    expect(report.performance.weeklyConsistency.daysElapsed).toBeLessThanOrEqual(7);
    expect(report.performance.weeklyConsistency.goalMetDays).toBeNull();
    expect(report.performance.planCompletionRate).toBeNull();
    expect(report.performance.planItems.planned).toBe(0);
    expect(Object.values(report.performance.pauseAttribution).every((n) => n === 0)).toBe(true);
    expect(report.performance.crossPeriod.focusMinutes.thisWeek).toBe(45);
    expect(report.performance.crossPeriod.focusMinutes.previousWeek).toBe(45);
    expect(report.performance.crossPeriod.focusMinutes.delta).toBe(0);
    expect(report.performance.crossPeriod.tasksDone.delta).toBe(0);
    expect(report.performance.crossPeriod.interruptions.delta).toBe(0);
  });
});

describe("wave-79 source pins (no silent regression to the serial chain)", () => {
  const src = readFileSync(resolve(ROOT, "src/modules/reports/summary.ts"), "utf8");

  it("has exactly ONE directly-awaited db read — the timezone gate (stage 1)", () => {
    expect((src.match(/await db\./g) ?? []).length).toBe(1);
    expect(src.indexOf("await db.userSettings.findUnique")).toBeGreaterThanOrEqual(0);
  });

  it("has exactly TWO parallel stages (independent reads + primary-dependent reads) — wave #81's six performance reads joined stage 2, they did NOT add a stage", () => {
    expect((src.match(/await Promise\.all\(\[/g) ?? []).length).toBe(2);
  });

  it("the settings gate precedes the parallel stage in source order", () => {
    expect(src.indexOf("await db.userSettings.findUnique")).toBeLessThan(
      src.indexOf("] = await Promise.all([")
    );
  });
});
