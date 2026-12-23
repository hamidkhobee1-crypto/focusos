// POST /api/ai/insight — one AI analyst for EVERY dashboard section (decision
// #26: «دستیار هوشمند» icon on all ten pages). The section-specific data is
// ALWAYS the user's own recorded rows — the model only describes/analyzes real
// data, never invents numbers, and its output is advisory (never evidence).
// Pure prompt/data logic lives in @/lib/ai/insight (unit-tested).

import { z } from "zod";
import {
  buildInsightMessages,
  formatDecisionsInsightData,
  formatEvidenceInsightData,
  formatExperimentsInsightData,
  formatFinanceInsightData,
  formatFocusInsightData,
  formatProfileInsightData,
  formatReportsInsightData,
  formatRisksInsightData,
  formatSettingsInsightData,
  formatWeeklyReviewInsightData,
  insightSchema,
  insightSectionSchema,
  sanitizeInsightOutput,
} from "@/lib/ai/insight";
import { runModelJson } from "@/lib/ai/run";
import { aiUnavailableError } from "@/lib/ai/errors";
import { assertMonthlyAiCap } from "@/lib/ai/quota";
import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { db } from "@/lib/db";

const bodySchema = z.object({ section: insightSectionSchema });

export const POST = withApi(
  { auth: true, rateLimit: { key: "ai-insight", max: 12, windowMs: 5 * 60_000 } },
  async ({ req, user }) => {
    if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
    // Hardening wave — the monthly cap (aiMonthlyRequestCap) is enforced here
    // for the first time; cap 0 = uncapped (per-route limits still apply).
    await assertMonthlyAiCap(user.id);
    const { section } = bodySchema.parse(await req.json());
    const userId = user.id;
    const since7d = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

    let lines: string[] = [];
    switch (section) {
      case "experiments": {
        const [rows, total] = await Promise.all([
          db.experiment.findMany({
            where: { userId },
            orderBy: { createdAt: "desc" },
            take: 12,
            select: { title: true, status: true, result: true },
          }),
          db.experiment.count({ where: { userId } }),
        ]);
        lines = formatExperimentsInsightData(rows, total);
        break;
      }
      case "focus": {
        const [rows, sessions, completed, abandoned, sum] = await Promise.all([
          db.focusSession.findMany({
            where: { userId, startedAt: { gte: since7d } },
            orderBy: { startedAt: "desc" },
            take: 12,
            select: { status: true, plannedMinutes: true, task: { select: { title: true } } },
          }),
          db.focusSession.count({ where: { userId, startedAt: { gte: since7d } } }),
          db.focusSession.count({ where: { userId, startedAt: { gte: since7d }, status: "COMPLETED" } }),
          db.focusSession.count({ where: { userId, startedAt: { gte: since7d }, status: "ABANDONED" } }),
          db.focusSession.aggregate({
            where: { userId, startedAt: { gte: since7d } },
            _sum: { plannedMinutes: true },
          }),
        ]);
        lines = formatFocusInsightData(
          rows.map((r) => ({ taskTitle: r.task.title, status: r.status, plannedMinutes: r.plannedMinutes })),
          {
            sessions,
            minutes: sum._sum.plannedMinutes ?? 0,
            completed,
            abandoned,
            windowDays: 7,
          }
        );
        break;
      }
      case "finance": {
        const [rows, sums] = await Promise.all([
          db.financialTransaction.findMany({
            where: { userId, kind: "ACTUAL" },
            orderBy: { occurredAt: "desc" },
            take: 12,
            select: {
              type: true,
              kind: true,
              status: true,
              amount: true,
              currency: true,
              category: true,
              description: true,
            },
          }),
          db.financialTransaction.groupBy({
            by: ["type"],
            where: { userId, kind: "ACTUAL", status: "COMPLETED" },
            _sum: { amount: true },
          }),
        ]);
        const income = sums.find((s) => s.type === "INCOME")?._sum.amount ?? 0;
        const expense = sums.find((s) => s.type === "EXPENSE")?._sum.amount ?? 0;
        lines = formatFinanceInsightData(rows, {
          income,
          expense,
          currency: rows[0]?.currency ?? "TOMAN", // wave #85
        });
        break;
      }
      case "risks": {
        const [rows, total] = await Promise.all([
          db.risk.findMany({
            where: { userId, status: { in: ["OPEN", "MONITORING"] } },
            orderBy: [{ probability: "desc" }, { impact: "desc" }],
            take: 12,
            select: { title: true, probability: true, impact: true, status: true },
          }),
          db.risk.count({ where: { userId } }),
        ]);
        lines = formatRisksInsightData(rows, total);
        break;
      }
      case "evidence": {
        const [rows, total] = await Promise.all([
          db.evidence.findMany({
            where: { userId },
            orderBy: { createdAt: "desc" },
            take: 12,
            select: { title: true, type: true },
          }),
          db.evidence.count({ where: { userId } }),
        ]);
        lines = formatEvidenceInsightData(rows, total);
        break;
      }
      case "decisions": {
        const [rows, total, open] = await Promise.all([
          db.decision.findMany({
            where: { userId },
            orderBy: { createdAt: "desc" },
            take: 10,
            select: { title: true, kind: true, status: true, actualOutcome: true },
          }),
          db.decision.count({ where: { userId } }),
          db.decision.count({ where: { userId, status: "OPEN" } }),
        ]);
        lines = formatDecisionsInsightData(
          rows.map((r) => ({
            title: r.title,
            kind: r.kind,
            status: r.status,
            hasActualOutcome: r.actualOutcome.trim().length > 0,
          })),
          total,
          open
        );
        break;
      }
      case "reports": {
        const [tasksDone, focusSum, evidenceCount, expDone, expRunning, openRisks, openDecisions, weeklyReviews] =
          await Promise.all([
            db.task.count({ where: { userId, status: "DONE", completedAt: { gte: since7d } } }),
            db.focusSession.aggregate({
              where: { userId, startedAt: { gte: since7d }, status: "COMPLETED" },
              _sum: { plannedMinutes: true },
            }),
            db.evidence.count({ where: { userId } }),
            db.experiment.count({ where: { userId, status: "DONE" } }),
            db.experiment.count({ where: { userId, status: "RUNNING" } }),
            db.risk.count({ where: { userId, status: "OPEN" } }),
            db.decision.count({ where: { userId, status: "OPEN" } }),
            db.weeklyReview.count({ where: { userId } }),
          ]);
        lines = formatReportsInsightData({
          tasksDoneLast7Days: tasksDone,
          focusMinutesLast7Days: focusSum._sum.plannedMinutes ?? 0,
          evidenceCount,
          experimentsDone: expDone,
          experimentsRunning: expRunning,
          openRisks,
          openDecisions,
          weeklyReviews,
        });
        break;
      }
      case "weekly-review": {
        const [rows, total] = await Promise.all([
          db.weeklyReview.findMany({
            where: { userId },
            orderBy: { createdAt: "desc" },
            take: 4,
            select: {
              weekStart: true,
              builtWhat: true,
              hypothesesConfirmed: true,
              hypothesesRejected: true,
              timeSpentMinutes: true,
              blockers: true,
              nextKeyAction: true,
            },
          }),
          db.weeklyReview.count({ where: { userId } }),
        ]);
        lines = formatWeeklyReviewInsightData(rows, total);
        break;
      }
      case "profile": {
        const settings = await db.userSettings.findUnique({ where: { userId } });
        lines = formatProfileInsightData({
          skills: settings?.skills ?? "[]",
          weeklyFreeHours: settings?.weeklyFreeHours ?? 0,
          budgetCap: settings?.budgetCap ?? 0,
          devices: settings?.devices ?? "",
          experienceLevel: settings?.experienceLevel ?? "UNKNOWN",
          automationLevel: settings?.automationLevel ?? "UNKNOWN",
          constraints: settings?.constraints ?? "",
          shortTermGoals: settings?.shortTermGoals ?? "",
          longTermGoals: settings?.longTermGoals ?? "",
          profileCompleted: Boolean(settings?.profileCompletedAt),
        });
        break;
      }
      case "settings": {
        const [settings, audits, backups, integration] = await Promise.all([
          db.userSettings.findUnique({ where: { userId } }),
          db.auditLog.findMany({
            where: { userId },
            orderBy: { createdAt: "desc" },
            take: 8,
            select: { action: true },
          }),
          db.backupRecord.count({ where: { userId } }),
          db.integration.findFirst({
            where: { userId },
            orderBy: { updatedAt: "desc" },
            select: { kind: true, status: true },
          }),
        ]);
        lines = formatSettingsInsightData({
          theme: settings?.theme ?? "DARK",
          timezone: settings?.timezone ?? "Asia/Tehran",
          dailyCapacityMinutes: settings?.dailyCapacityMinutes ?? 180,
          currency: settings?.currency ?? "TOMAN", // wave #85
          weeklyFreeHours: settings?.weeklyFreeHours ?? 0,
          recentAuditActions: audits.map((a) => a.action),
          backupCount: backups,
          integrationStatus: integration
            ? `${integration.kind}: ${integration.status}`
            : "بدون اتصال",
        });
        break;
      }
    }

    const result = await runModelJson(buildInsightMessages(section, lines), insightSchema, {
      endpoint: "ai/insight",
      userId: user.id,
      role: "ANALYST",
    });
    if ("failure" in result) throw aiUnavailableError(result.failure);

    return jsonOk({ insight: sanitizeInsightOutput(result.data), source: result.model, section });
  }
);
