/**
 * Reports service — the three mandated indicators stay INDEPENDENT
 * (execution / time / financial are never merged into a single success %).
 * V1 ships execution + time; the financial block appears only when real
 * transactions exist (module lands in V4).
 */

import { db } from "@/lib/db";
import { dayStringInTz, startOfDayInTz, weekStartString, addDays } from "@/lib/time";
import { summarizeFinance } from "@/modules/finance/calc";

export async function buildReport(userId: string, tzOverride?: string) {
  const settings = await db.userSettings.findUnique({ where: { userId } });
  const tz = tzOverride ?? settings?.timezone ?? "Asia/Tehran";
  const now = new Date();
  const today = dayStringInTz(now, tz);
  const weekStart = weekStartString(today);
  const weekStartDate = startOfDayInTz(tz, weekStart);
  const tomorrowStart = startOfDayInTz(tz, addDays(today, 1));

  const primary = await db.project.findFirst({
    where: { userId, role: "MAIN", status: { in: ["ACTIVE", "BLOCKED"] } },
    select: { id: true, title: true, status: true, activatedAt: true, targetMetric: true },
  });

  const statusCounts = await db.task.groupBy({
    by: ["status"],
    where: { userId },
    _count: { _all: true },
  });
  const countBy = (s: string) =>
    statusCounts.find((c) => c.status === s)?._count._all ?? 0;
  const openTasks =
    countBy("TODO") + countBy("IN_PROGRESS") + countBy("REVIEW") + countBy("BLOCKED");
  const doneTasks = countBy("DONE");

  const doneThisWeek = await db.task.count({
    where: { userId, status: "DONE", completedAt: { gte: weekStartDate } },
  });

  const overdueTasks = await db.task.count({
    where: { userId, dueDate: { lt: now }, status: { in: ["TODO", "IN_PROGRESS", "REVIEW", "BLOCKED"] } },
  });
  const dueTodayTasks = await db.task.count({
    where: {
      userId,
      dueDate: { gte: startOfDayInTz(tz, today), lt: tomorrowStart },
      status: { in: ["TODO", "IN_PROGRESS", "REVIEW", "BLOCKED"] },
    },
  });
  const blockedTasks = countBy("BLOCKED");

  const milestones = await db.projectMilestone.findMany({
    where: { userId, status: "OPEN" },
    select: { id: true, title: true, dueDate: true, projectId: true },
    orderBy: { dueDate: "asc" },
    take: 5,
  });
  const overdueMilestones = milestones.filter((m) => m.dueDate && m.dueDate < now);

  const focusMinutesToday =
    (
      await db.timeEntry.aggregate({
        where: { userId, startedAt: { gte: startOfDayInTz(tz, today) } },
        _sum: { minutes: true },
      })
    )._sum.minutes ?? 0;
  const focusMinutesWeek =
    (
      await db.timeEntry.aggregate({
        where: { userId, startedAt: { gte: weekStartDate } },
        _sum: { minutes: true },
      })
    )._sum.minutes ?? 0;

  let execution: {
    primaryProject: { id: string; title: string; status: string } | null;
    openTasks: number;
    doneTasks: number;
    doneThisWeek: number;
    progressPercent: number;
    milestones: { id: string; title: string; dueDate: string | null; overdue: boolean }[];
  } | null = null;

  if (primary) {
    const projTasks = await db.task.findMany({
      where: { projectId: primary.id, status: { notIn: ["CANCELLED"] } },
      select: { status: true },
    });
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

  const estimateAgg = primary
    ? await db.task.aggregate({
        where: { projectId: primary.id, status: { notIn: ["CANCELLED"] } },
        _sum: { estimatedMinutes: true, actualMinutes: true },
      })
    : null;

  const ideasCount = await db.idea.count({ where: { userId, status: "BACKLOG" } });
  const archivedIdeas = await db.idea.count({ where: { userId, status: "ARCHIVED" } });
  const scoredIdeas = await db.ideaScore.count({ where: { userId } });

  // Decision memory & learning — honest counts + the latest evaluated decisions
  // so prediction ↔ reality comparisons stay visible. No accuracy percentage is
  // fabricated: judging whether a prediction "came true" is the user's call.
  const [openDecisions, evaluatedDecisions] = await Promise.all([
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
  ]);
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

  const txs = await db.financialTransaction.findMany({
    where: { userId },
    select: { type: true, status: true, kind: true, amount: true },
  });
  const finance = summarizeFinance(
    txs.map((t) => ({
      type: t.type as "INCOME" | "EXPENSE",
      status: t.status as "PENDING" | "COMPLETED",
      kind: t.kind as "ACTUAL" | "ESTIMATED" | "POTENTIAL",
      amount: t.amount,
    }))
  );

  const warnings: string[] = [];
  if (!primary) warnings.push("هیچ پروژه‌ی اصلی فعالی ندارید — از صندوق ایده‌ها یکی را انتخاب کنید.");
  if (overdueTasks > 0) warnings.push(`${overdueTasks} وظیفه از موعدش گذشته است.`);
  if (blockedTasks > 0) warnings.push(`${blockedTasks} وظیفه در وضعیت مسدود است.`);
  if (overdueMilestones.length > 0) warnings.push(`${overdueMilestones.length} Milestone از موعد گذشته است.`);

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
    warnings,
  };
}

export type FocusOsReport = Awaited<ReturnType<typeof buildReport>>;
