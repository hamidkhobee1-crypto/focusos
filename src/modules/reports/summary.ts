/**
 * Reports service — the three mandated indicators stay INDEPENDENT
 * (execution / time / financial are never merged into a single success %).
 * V1 ships execution + time; the financial block appears only when real
 * transactions exist (module lands in V4).
 *
 * Wave #79 — distress-window restructure. The 2026-12-16 16:30:37 UTC
 * production incident (Error 1102 «Worker exceeded resource limits» on
 * GET /dashboard, Ray a6af12db1e09a23e) landed in a documented Turso
 * degradation window: this function used to issue FIFTEEN sequential DB
 * round-trips, so one slow backend multiplied into a 15-latency request
 * while the dashboard page fired its other APIs in parallel — exactly the
 * invocation that died first in production was this serial one
 * (/api/reports/summary → 503 × 10.3s) while the already-parallel
 * /api/focus survived. The reads are restructured into THREE stages with
 * the OUTPUT UNCHANGED: (1) the timezone-gating settings read, (2) every
 * independent read in one Promise.all, (3) the two reads that genuinely
 * depend on the primary project's id. No number, field or honesty rule
 * changes — only the round-trip topology.
 */

import { db } from "@/lib/db";
import { dayStringInTz, startOfDayInTz, weekStartString, addDays } from "@/lib/time";
import { summarizeFinance } from "@/modules/finance/calc";

export async function buildReport(userId: string, tzOverride?: string) {
  // STAGE 1 — the only read that gates the rest: the timezone. Same honesty
  // as before — if this read fails, the report fails (no silent default).
  const settings = await db.userSettings.findUnique({ where: { userId } });
  const tz = tzOverride ?? settings?.timezone ?? "Asia/Tehran";
  const now = new Date();
  const today = dayStringInTz(now, tz);
  const weekStart = weekStartString(today);
  const weekStartDate = startOfDayInTz(tz, weekStart);
  const tomorrowStart = startOfDayInTz(tz, addDays(today, 1));

  // STAGE 2 — every read below is independent of the others (they were
  // sequential historically — pure round-trip waste, and under a degraded
  // backend the multiplied latency). One parallel round, each read still
  // individually bounded by the db-timeout + transient-retry extension.
  const [
    primary,
    statusCounts,
    doneThisWeek,
    overdueTasks,
    dueTodayTasks,
    milestones,
    focusTodayAgg,
    focusWeekAgg,
    ideasCount,
    archivedIdeas,
    scoredIdeas,
    openDecisions,
    evaluatedDecisions,
    txs,
    openPauseCount,
    weekPauseCount,
    weekDoneSessions,
    resolvedRecoveryRows,
    planAccuracyAgg,
  ] = await Promise.all([
    db.project.findFirst({
      where: { userId, role: "MAIN", status: { in: ["ACTIVE", "BLOCKED"] } },
      select: { id: true, title: true, status: true, activatedAt: true, targetMetric: true },
    }),
    db.task.groupBy({
      by: ["status"],
      where: { userId },
      _count: { _all: true },
    }),
    db.task.count({
      where: { userId, status: "DONE", completedAt: { gte: weekStartDate } },
    }),
    db.task.count({
      where: { userId, dueDate: { lt: now }, status: { in: ["TODO", "IN_PROGRESS", "REVIEW", "BLOCKED"] } },
    }),
    db.task.count({
      where: {
        userId,
        dueDate: { gte: startOfDayInTz(tz, today), lt: tomorrowStart },
        status: { in: ["TODO", "IN_PROGRESS", "REVIEW", "BLOCKED"] },
      },
    }),
    db.projectMilestone.findMany({
      where: { userId, status: "OPEN" },
      select: { id: true, title: true, dueDate: true, projectId: true },
      orderBy: { dueDate: "asc" },
      take: 5,
    }),
    db.timeEntry.aggregate({
      where: { userId, startedAt: { gte: startOfDayInTz(tz, today) } },
      _sum: { minutes: true },
    }),
    db.timeEntry.aggregate({
      where: { userId, startedAt: { gte: weekStartDate } },
      _sum: { minutes: true },
    }),
    db.idea.count({ where: { userId, status: "BACKLOG" } }),
    db.idea.count({ where: { userId, status: "ARCHIVED" } }),
    db.ideaScore.count({ where: { userId } }),
    db.decision.count({ where: { userId, status: "OPEN" } }),
    db.decision.findMany({
      where: { userId, status: "EVALUATED" },
      orderBy: { updatedAt: "desc" },
      take: 3,
      select: {
        id: true,
        title: true,
        kind: true,
        expectedOutcome: true,
        actualOutcome: true,
        evaluateAt: true,
      },
    }),
    db.financialTransaction.findMany({
      where: { userId },
      select: { type: true, status: true, kind: true, amount: true },
    }),
    // Wave #80 — the Recovery block (دفتر توقف‌ها): every number below is
    // REAL arithmetic over the user's own ledger rows; a ratio/average with
    // no denominator stays null (never a fabricated percentage). Recovery
    // duration needs per-row math in JS (Prisma cannot sum DateTimes), so
    // the read is the latest 100 resolved records of the 90-day window —
    // a stated bound, never an invented total.
    db.pauseRecord.count({ where: { userId, resolvedAt: null } }),
    db.pauseRecord.count({
      where: { userId, pausedAt: { gte: weekStartDate } },
    }),
    db.focusSession.count({
      where: { userId, status: "COMPLETED", startedAt: { gte: weekStartDate } },
    }),
    db.pauseRecord.findMany({
      where: {
        userId,
        resolvedAt: { gte: new Date(now.getTime() - 90 * 86_400_000) },
      },
      orderBy: { resolvedAt: "desc" },
      take: 100,
      select: { pausedAt: true, resolvedAt: true },
    }),
    db.task.aggregate({
      where: { userId, status: "DONE", actualMinutes: { gt: 0 } },
      _sum: { estimatedMinutes: true, actualMinutes: true },
    }),
  ]);

  const countBy = (s: string) =>
    statusCounts.find((c) => c.status === s)?._count._all ?? 0;
  const openTasks =
    countBy("TODO") + countBy("IN_PROGRESS") + countBy("REVIEW") + countBy("BLOCKED");
  const doneTasks = countBy("DONE");
  const blockedTasks = countBy("BLOCKED");
  const overdueMilestones = milestones.filter((m) => m.dueDate && m.dueDate < now);
  const focusMinutesToday = focusTodayAgg._sum.minutes ?? 0;
  const focusMinutesWeek = focusWeekAgg._sum.minutes ?? 0;

  // STAGE 3 — the only reads that genuinely depend on an earlier result:
  // the primary project's id. They parallelize with each other.
  const projTasks: Array<{ status: string }> = [];
  let estimateAgg: { _sum: { estimatedMinutes: number | null; actualMinutes: number | null } } | null =
    null;
  if (primary) {
    const [projectTaskRows, projectEstimateAgg] = await Promise.all([
      db.task.findMany({
        where: { projectId: primary.id, status: { notIn: ["CANCELLED"] } },
        select: { status: true },
      }),
      db.task.aggregate({
        where: { projectId: primary.id, status: { notIn: ["CANCELLED"] } },
        _sum: { estimatedMinutes: true, actualMinutes: true },
      }),
    ]);
    projTasks.push(...projectTaskRows);
    estimateAgg = projectEstimateAgg;
  }

  let execution: {
    primaryProject: { id: string; title: string; status: string } | null;
    openTasks: number;
    doneTasks: number;
    doneThisWeek: number;
    progressPercent: number;
    milestones: { id: string; title: string; dueDate: string | null; overdue: boolean }[];
  } | null = null;

  if (primary) {
    const projDone = projTasks.filter((t) => t.status === "DONE").length;
    execution = {
      primaryProject: { id: primary.id, title: primary.title, status: primary.status },
      openTasks,
      doneTasks,
      doneThisWeek,
      progressPercent:
        projTasks.length > 0 ? Math.round((projDone / projTasks.length) * 100) : 0,
      milestones: milestones.map((m) => ({
        id: m.id,
        title: m.title,
        dueDate: m.dueDate ? m.dueDate.toISOString() : null,
        overdue: Boolean(m.dueDate && m.dueDate < now),
      })),
    };
  }

  // Decision memory & learning — honest counts + the latest evaluated decisions
  // so prediction ↔ reality comparisons stay visible. No accuracy percentage is
  // fabricated: judging whether a prediction "came true" is the user's call.
  const decisionMemory = {
    openCount: openDecisions,
    latestEvaluated: evaluatedDecisions.map((d) => ({
      id: d.id,
      title: d.title,
      kind: d.kind,
      expectedOutcome: d.expectedOutcome,
      actualOutcome: d.actualOutcome,
      evaluateAt: d.evaluateAt ? d.evaluateAt.toISOString() : null,
    })),
  };

  const finance = summarizeFinance(
    txs.map((t) => ({
      type: t.type as "INCOME" | "EXPENSE",
      status: t.status as "PENDING" | "COMPLETED",
      kind: t.kind as "ACTUAL" | "ESTIMATED" | "POTENTIAL",
      amount: t.amount,
    }))
  );

  // Wave #80 — the Recovery block (دفتر توقف‌ها). Honest arithmetic only:
  // interruptionRate exists only when the denominator (completed focus
  // sessions this week) is > 0; avgRecoveryHours exists only over the real
  // resolved records of the bounded 90-day window; planAccuracyRatio is the
  // REAL minutes ratio (actual/estimated) over completed tasks with actual
  // time recorded — never a fabricated "success percentage".
  const recoveryDurations = resolvedRecoveryRows
    .filter((r) => r.resolvedAt !== null)
    .map((r) => r.resolvedAt!.getTime() - r.pausedAt.getTime())
    .filter((d) => Number.isFinite(d) && d > 0);
  const recovery = {
    openPauses: openPauseCount,
    weekInterruptions: weekPauseCount,
    weekCompletedSessions: weekDoneSessions,
    interruptionRate:
      weekDoneSessions > 0
        ? Math.round((weekPauseCount / weekDoneSessions) * 100) / 100
        : null,
    avgRecoveryHours:
      recoveryDurations.length > 0
        ? Math.round(
            (recoveryDurations.reduce((a, b) => a + b, 0) / recoveryDurations.length / 3_600_000) * 10
          ) / 10
        : null,
    recoverySampleSize: recoveryDurations.length,
    planAccuracyRatio:
      planAccuracyAgg._sum.estimatedMinutes !== null && (planAccuracyAgg._sum.estimatedMinutes ?? 0) > 0
        ? Math.round(
            ((planAccuracyAgg._sum.actualMinutes ?? 0) / (planAccuracyAgg._sum.estimatedMinutes ?? 1)) * 100
          ) / 100
        : null,
  };

  const warnings: string[] = [];
  if (!primary) warnings.push("هیچ پروژه‌ی اصلی فعالی ندارید — از صندوق ایده‌ها یکی را انتخاب کنید.");
  if (overdueTasks > 0) warnings.push(`${overdueTasks} وظیفه از موعدش گذشته است.`);
  if (blockedTasks > 0) warnings.push(`${blockedTasks} وظیفه در وضعیت مسدود است.`);
  if (overdueMilestones.length > 0) warnings.push(`${overdueMilestones.length} نقطهٔ عطف از موعد گذشته است.`);

  return {
    generatedAt: now.toISOString(),
    timezone: tz,
    today,
    weekStart,
    execution: execution ?? {
      primaryProject: null,
      openTasks,
      doneTasks,
      doneThisWeek,
      progressPercent: 0,
      milestones: [],
    },
    time: {
      focusMinutesToday,
      focusMinutesWeek,
      estimatedMinutes: estimateAgg?._sum.estimatedMinutes ?? 0,
      actualMinutes: estimateAgg?._sum.actualMinutes ?? 0,
    },
    validation: {
      // Independent indicator — populated by the validation module (V3). V1 reports only real data: nothing fake.
      status: "NOT_STARTED" as const,
    },
    finance: {
      // Independent indicator — appears with real data only; zero transactions => all zeros (never presented as success).
      ...finance,
      hasTransactions: txs.length > 0,
    },
    ideas: { backlog: ideasCount, archived: archivedIdeas, scored: scoredIdeas },
    decisionMemory,
    // Wave #80 — دفتر توقف‌ها: the Recovery engine's own indicator block.
    recovery,
    warnings,
  };
}

export type FocusOsReport = Awaited<ReturnType<typeof buildReport>>;
