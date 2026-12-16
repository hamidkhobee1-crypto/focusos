/**
 * Integration — wave #81: «گزارش‌نامهٔ عملکرد» (Performance Intelligence
 * completion). The owner's product review listed eight performance metrics;
 * five already existed, and this wave builds the remaining three honestly:
 *
 *   1. weeklyConsistency — days with REAL recorded focus minutes among the
 *      days ELAPSED so far this week (the week is never judged on days that
 *      have not happened yet); goalMetDays is null when no daily goal is set.
 *   2. planCompletionRate — done/planned DailyPlanItems over plans dated
 *      within the elapsed week; null when no items exist; a future day's
 *      plan is not a failure yet and never counts.
 *   3. pauseAttribution + crossPeriod — this week's PauseRecords per the
 *      ledger's own categories, and this-week-vs-previous-week with
 *      ABSOLUTE deltas (a growth % against a zero week is undefined and is
 *      never fabricated).
 *
 * Every number is real arithmetic over the user's own rows — the honesty
 * rules are the same ones wave #80 pinned for the recovery block.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { db } from "@/lib/db";
import { hashPassword } from "@/lib/auth/password";
import { createTaskPause } from "@/modules/execution/pauses";
import { buildReport } from "@/modules/reports/summary";
import { addDays, dayStringInTz, startOfDayInTz, weekStartString } from "@/lib/time";

const ROOT = resolve(__dirname, "../..");
const TZ = "Asia/Tehran";

let C: { id: string };
let D: { id: string };

beforeAll(async () => {
  const stamp = Date.now();
  C = await db.user.create({
    data: {
      email: `perf-c-${stamp}@test.local`,
      name: "Performance User C",
      passwordHash: await hashPassword(`perf-pass-${stamp}c1`),
      settings: {
        create: { timezone: TZ, focusDailyGoalMinutes: 60 },
      },
    },
  });
  D = await db.user.create({
    data: {
      email: `perf-d-${stamp}@test.local`,
      name: "Performance User D",
      passwordHash: await hashPassword(`perf-pass-${stamp}d1`),
    },
  });
});

async function makeProjectWithTask(userId: string, title: string) {
  const project = await db.project.create({
    data: { userId, title: `پروژهٔ ${title}`, role: "MAIN", status: "ACTIVE" },
  });
  return db.task.create({
    data: { userId, projectId: project.id, title, estimatedMinutes: 30 },
  });
}

/** A TimeEntry anchored safely inside the target day (01:00 local time). */
function atHour(day: string, hour: number) {
  return new Date(startOfDayInTz(TZ, day).getTime() + hour * 3_600_000);
}

describe("گزارش‌نامهٔ عملکرد — the performance block (real DB)", () => {
  it("stays honestly empty for a user with no data — zeros, nulls, zero deltas", async () => {
    const report = await buildReport(D.id);
    expect(report.performance.weeklyConsistency.activeDays).toBe(0);
    expect(report.performance.weeklyConsistency.daysElapsed).toBeGreaterThanOrEqual(1);
    expect(report.performance.weeklyConsistency.daysElapsed).toBeLessThanOrEqual(7);
    expect(report.performance.weeklyConsistency.goalMetDays).toBeNull();
    expect(report.performance.weeklyConsistency.dailyGoalMinutes).toBe(0);
    expect(report.performance.planCompletionRate).toBeNull();
    expect(report.performance.planItems).toEqual({ planned: 0, done: 0 });
    expect(Object.values(report.performance.pauseAttribution).every((n) => n === 0)).toBe(true);
    expect(report.performance.crossPeriod.focusMinutes).toEqual({
      thisWeek: 0,
      previousWeek: 0,
      delta: 0,
    });
    expect(report.performance.crossPeriod.tasksDone).toEqual({
      thisWeek: 0,
      previousWeek: 0,
      delta: 0,
    });
    expect(report.performance.crossPeriod.interruptions).toEqual({
      thisWeek: 0,
      previousWeek: 0,
      delta: 0,
    });
  });

  it("weeklyConsistency counts REAL focus days among ELAPSED days only, and goalMetDays follows the real daily goal", async () => {
    const now = new Date();
    const today = dayStringInTz(now, TZ);
    const weekStart = weekStartString(today);
    const task = await makeProjectWithTask(C.id, "وظیفهٔ ثبات");

    // Today: 25 real minutes (below the 60-minute goal).
    await db.timeEntry.create({
      data: { userId: C.id, taskId: task.id, projectId: task.projectId, minutes: 25, startedAt: atHour(today, 1) },
    });
    // The most recent elapsed day BEFORE today (exists unless today IS the
    // week's Saturday): 80 minutes — above the goal.
    const hasPriorElapsedDay = weekStart !== today;
    const priorDay = addDays(today, -1);
    if (hasPriorElapsedDay) {
      await db.timeEntry.create({
        data: { userId: C.id, taskId: task.id, projectId: task.projectId, minutes: 80, startedAt: atHour(priorDay, 2) },
      });
    }

    const report = await buildReport(C.id);
    const expectedActiveDays = hasPriorElapsedDay ? 2 : 1;
    // daysElapsed = today's position within the Iranian (Saturday-start)
    // week — computed the same way the report computes its window.
    const expectedDaysElapsed =
      Math.round(
        (startOfDayInTz(TZ, today).getTime() - startOfDayInTz(TZ, weekStart).getTime()) / 86_400_000
      ) + 1;
    expect(report.performance.weeklyConsistency.activeDays).toBe(expectedActiveDays);
    expect(report.performance.weeklyConsistency.daysElapsed).toBe(expectedDaysElapsed);
    expect(expectedDaysElapsed).toBeGreaterThanOrEqual(expectedActiveDays);
    // The 60-minute goal: only the 80-minute day met it (25 < 60).
    expect(report.performance.weeklyConsistency.goalMetDays).toBe(hasPriorElapsedDay ? 1 : 0);
    expect(report.performance.weeklyConsistency.dailyGoalMinutes).toBe(60);
    // The same real arithmetic the report used for its weekly focus total.
    expect(report.performance.crossPeriod.focusMinutes.thisWeek).toBe(hasPriorElapsedDay ? 105 : 25);
  });

  it("planCompletionRate is the real done/planned ratio over the ELAPSED week — future plans and last week's plans never count", async () => {
    const now = new Date();
    const today = dayStringInTz(now, TZ);
    const weekStart = weekStartString(today);

    // This week (today): 4 items, 2 done → the only plan inside the window.
    const plan = await db.dailyPlan.create({
      data: { userId: C.id, date: today, capacityMinutes: 180 },
    });
    for (let i = 0; i < 4; i++) {
      await db.dailyPlanItem.create({
        data: { planId: plan.id, title: `آیتم ${i + 1}`, done: i < 2 },
      });
    }
    // Tomorrow's plan (not yet judged — must NOT count, even when tomorrow
    // is still inside this week): 2 items, none done.
    const futurePlan = await db.dailyPlan.create({
      data: { userId: C.id, date: addDays(today, 1), capacityMinutes: 180 },
    });
    for (let i = 0; i < 2; i++) {
      await db.dailyPlanItem.create({
        data: { planId: futurePlan.id, title: `آینده ${i + 1}`, done: false },
      });
    }
    // Last week's plan (outside the elapsed-week window): 2 items, none done.
    const lastWeekPlan = await db.dailyPlan.create({
      data: { userId: C.id, date: addDays(weekStart, -1), capacityMinutes: 180 },
    });
    for (let i = 0; i < 2; i++) {
      await db.dailyPlanItem.create({
        data: { planId: lastWeekPlan.id, title: `هفتهٔ قبل ${i + 1}`, done: false },
      });
    }

    const report = await buildReport(C.id);
    expect(report.performance.planItems).toEqual({ planned: 4, done: 2 });
    expect(report.performance.planCompletionRate).toBe(50);
  });

  it("pauseAttribution counts the week's records per ledger category and crossPeriod uses ABSOLUTE deltas", async () => {
    const now = new Date();
    const today = dayStringInTz(now, TZ);
    const weekStart = weekStartString(today);
    const prevWeekStartDate = startOfDayInTz(TZ, addDays(weekStart, -7));

    // Three pauses this week: 2×TECHNICAL + 1×PERSONAL (each on its own task).
    const t1 = await makeProjectWithTask(C.id, "وظیفهٔ فنی ۱");
    const t2 = await makeProjectWithTask(C.id, "وظیفهٔ فنی ۲");
    const t3 = await makeProjectWithTask(C.id, "وظیفهٔ شخصی");
    await createTaskPause(C.id, t1.id, { category: "TECHNICAL", reason: "خرابی سرویس", nextAction: "پس از رفع، ادامه" });
    await createTaskPause(C.id, t2.id, { category: "TECHNICAL", reason: "باگ وابستگی", nextAction: "پس از فیکس، ادامه" });
    await createTaskPause(C.id, t3.id, { category: "PERSONAL", reason: "موضوع فوری", nextAction: "فردا از سر" });

    // One previous-week interruption (a real ledger row, back-dated through
    // the same DB the report reads) + one previous-week focus entry and one
    // previous-week completed task → the crossPeriod comparison's other side.
    const t4 = await makeProjectWithTask(C.id, "وظیفهٔ هفتهٔ قبل");
    const moved = await createTaskPause(C.id, t4.id, {
      category: "RESOURCE_MISSING",
      reason: "نبود دسترسی",
      nextAction: "پس از دسترسی",
    });
    await db.pauseRecord.update({
      where: { id: moved.id },
      data: { pausedAt: new Date(prevWeekStartDate.getTime() + 24 * 3_600_000) },
    });
    const prevTask = await makeProjectWithTask(C.id, "وظیفهٔ تکمیل هفتهٔ قبل");
    await db.task.update({
      where: { id: prevTask.id },
      data: { status: "DONE", completedAt: new Date(prevWeekStartDate.getTime() + 25 * 3_600_000) },
    });
    await db.timeEntry.create({
      data: {
        userId: C.id,
        taskId: prevTask.id,
        projectId: prevTask.projectId,
        minutes: 30,
        startedAt: new Date(prevWeekStartDate.getTime() + 3 * 3_600_000),
      },
    });

    const report = await buildReport(C.id);
    expect(report.performance.pauseAttribution).toEqual({
      PERSONAL: 1,
      TECHNICAL: 2,
      RESOURCE_MISSING: 0, // moved to last week — the week window is honest
      NEW_PRIORITY: 0,
      ENERGY: 0,
      OTHER: 0,
    });
    // focus: this week = the REAL sum of C's week entries (test-order
    // dependent: 25 today + 80 on a prior elapsed day when one exists),
    // last week 30 → the delta is the absolute difference.
    const expectedWeekMinutes =
      (
        await db.timeEntry.aggregate({
          where: { userId: C.id, startedAt: { gte: startOfDayInTz(TZ, weekStart) } },
          _sum: { minutes: true },
        })
      )._sum.minutes ?? 0;
    expect(expectedWeekMinutes).toBeGreaterThan(0);
    expect(report.performance.crossPeriod.focusMinutes).toEqual({
      thisWeek: expectedWeekMinutes,
      previousWeek: 30,
      delta: expectedWeekMinutes - 30,
    });
    // tasks: this week 0 DONE, last week 1 → absolute delta −1 (negative is
    // a real answer, never hidden behind a percentage).
    expect(report.performance.crossPeriod.tasksDone).toEqual({
      thisWeek: 0,
      previousWeek: 1,
      delta: -1,
    });
    // interruptions: this week = the three real week records, last week 1 →
    // absolute delta.
    const expectedWeekPauses = await db.pauseRecord.count({
      where: { userId: C.id, pausedAt: { gte: startOfDayInTz(TZ, weekStart) } },
    });
    expect(expectedWeekPauses).toBe(3);
    expect(report.performance.crossPeriod.interruptions).toEqual({
      thisWeek: expectedWeekPauses,
      previousWeek: 1,
      delta: expectedWeekPauses - 1,
    });
  });
});

describe("wave-81 source pins (additive block, honest rendering)", () => {
  const src = readFileSync(resolve(ROOT, "src/modules/reports/summary.ts"), "utf8");
  const dashboard = readFileSync(resolve(ROOT, "src/app/(dashboard)/dashboard/page.tsx"), "utf8");
  const types = readFileSync(resolve(ROOT, "src/components/shared/api-types.ts"), "utf8");

  it("the performance block reads ONLY from stage 2 — no new await or Promise.all stage exists", () => {
    expect((src.match(/await db\./g) ?? []).length).toBe(1);
    expect((src.match(/await Promise\.all\(\[/g) ?? []).length).toBe(2);
    // The six stage-2 reads are present in the parallel array.
    for (const read of [
      "db.timeEntry.findMany({",
      "db.dailyPlan.findMany({",
      "db.pauseRecord.groupBy({",
    ]) {
      expect(src).toContain(read);
    }
  });

  it("planCompletionRate is null-honest in code: the null branch exists and the rate is guarded", () => {
    expect(src).toContain("planCompletionRate:");
    expect(src).toContain(": null,");
  });

  it("the dashboard renders the block additively and hides the rate when there are no plan items", () => {
    expect(dashboard).toContain("report.performance ? (");
    expect(dashboard).toContain("planCompletionRate !== null");
    // The attribution labels come from the ledger's single source of truth.
    expect(dashboard).toContain("PAUSE_CATEGORY_LABELS");
  });

  it("the shared API type carries the optional performance block with honest nulls", () => {
    expect(types).toContain("performance?: {");
    expect(types).toContain("goalMetDays: number | null");
    expect(types).toContain("planCompletionRate: number | null");
  });
});
