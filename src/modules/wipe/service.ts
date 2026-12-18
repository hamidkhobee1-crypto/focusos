/**
 * Wave #90 — «پاک کردن تمام موارد ایجاد شده» (owner request: a single click
 * that wipes every created plan/item so the account starts from a genuinely
 * empty workspace).
 *
 * The contract is the mirror image of the wave-#84 factory reset:
 *  - factory-reset resets PREFERENCES and deletes NOTHING (by design);
 *  - wipe-all-data deletes ALL BUSINESS DATA and touches NO preference —
 *    the account identity, UserSettings, the audit trail, backups, push
 *    subscriptions and AI usage accounting all survive, and the wipe itself
 *    is audited (data.wipe_all) INSIDE the same transaction with the real
 *    per-model counts as metadata.
 *
 * Honesty rules:
 *  - ONE atomic transaction: any failure rolls back the whole sequence —
 *    a half-wiped workspace is never possible.
 *  - The answer carries the real per-model deletion counts, so the UI never
 *    invents a summary.
 *  - AIRequest/AIUsage stay: they are usage telemetry feeding the monthly
 *    cap accounting — deleting them would silently reset quota ceilings.
 *  - PushSubscription stays: a device registration, not created content.
 *  - BackupRecord stays: the restore path is the only undo this action has.
 *
 * Deletion order follows the real FK graph (children first, parents last);
 * userless join rows (TaskDependency, DailyPlanItem) are matched through
 * their parent relations.
 */

import { db } from "@/lib/db";
import { writeAudit } from "@/lib/audit";

// A type ALIAS (not an interface) on purpose: aliases carry the implicit
// index signature that makes them assignable to writeAudit's
// `meta: Record<string, unknown>` — the counts ride the audit row verbatim.
export type WipeCounts = {
  adaptiveReviewDecisions: number;
  strategyAttempts: number;
  pauseRecords: number;
  focusSessions: number;
  timeEntries: number;
  taskChecklistItems: number;
  taskDependencies: number;
  dailyPlanItems: number;
  dailyPlans: number;
  experiments: number;
  evidence: number;
  risks: number;
  decisions: number;
  financialTransactions: number;
  radarAnalyses: number;
  opportunities: number;
  launchItems: number;
  researchRuns: number;
  deliverables: number;
  projectGoals: number;
  projectMilestones: number;
  projectPhases: number;
  tasks: number;
  projects: number;
  ideas: number;
  weeklyReviews: number;
  notifications: number;
}

export async function wipeAllUserData(userId: string): Promise<WipeCounts> {
  return db.$transaction(async (tx) => {
    const counts: WipeCounts = {
      // ── اجرا و یادگیری (attempts → pauses → focus/time) ──
      adaptiveReviewDecisions: (
        await tx.adaptiveReviewDecision.deleteMany({ where: { userId } })
      ).count,
      strategyAttempts: (await tx.strategyAttempt.deleteMany({ where: { userId } })).count,
      pauseRecords: (await tx.pauseRecord.deleteMany({ where: { userId } })).count,
      focusSessions: (await tx.focusSession.deleteMany({ where: { userId } })).count,
      timeEntries: (await tx.timeEntry.deleteMany({ where: { userId } })).count,
      taskChecklistItems: (await tx.taskChecklist.deleteMany({ where: { userId } })).count,
      // TaskDependency carries no userId — it belongs to either side of the pair.
      taskDependencies: (
        await tx.taskDependency.deleteMany({
          where: { OR: [{ task: { userId } }, { dependsOn: { userId } }] },
        })
      ).count,
      // ── برنامهٔ امروز ──
      dailyPlanItems: (
        await tx.dailyPlanItem.deleteMany({ where: { plan: { userId } } })
      ).count,
      dailyPlans: (await tx.dailyPlan.deleteMany({ where: { userId } })).count,
      // ── دانش و ریسک ──
      experiments: (await tx.experiment.deleteMany({ where: { userId } })).count,
      evidence: (await tx.evidence.deleteMany({ where: { userId } })).count,
      risks: (await tx.risk.deleteMany({ where: { userId } })).count,
      decisions: (await tx.decision.deleteMany({ where: { userId } })).count,
      financialTransactions: (
        await tx.financialTransaction.deleteMany({ where: { userId } })
      ).count,
      // ── درآمد ──
      radarAnalyses: (await tx.radarAnalysis.deleteMany({ where: { userId } })).count,
      opportunities: (await tx.opportunity.deleteMany({ where: { userId } })).count,
      // ── پروژه‌ها (children first) ──
      launchItems: (await tx.launchItem.deleteMany({ where: { userId } })).count,
      researchRuns: (await tx.researchRun.deleteMany({ where: { userId } })).count,
      deliverables: (await tx.deliverable.deleteMany({ where: { userId } })).count,
      projectGoals: (await tx.projectGoal.deleteMany({ where: { userId } })).count,
      projectMilestones: (await tx.projectMilestone.deleteMany({ where: { userId } })).count,
      projectPhases: (await tx.projectPhase.deleteMany({ where: { userId } })).count,
      tasks: (await tx.task.deleteMany({ where: { userId } })).count,
      projects: (await tx.project.deleteMany({ where: { userId } })).count,
      // Ideas last among content — IdeaScore cascades, radar/research run
      // history keeps its honest SetNull provenance.
      ideas: (await tx.idea.deleteMany({ where: { userId } })).count,
      // ── رویدادهای مشتق‌شده ──
      weeklyReviews: (await tx.weeklyReview.deleteMany({ where: { userId } })).count,
      notifications: (await tx.notification.deleteMany({ where: { userId } })).count,
    };
    await writeAudit(
      {
        userId,
        action: "data.wipe_all",
        entity: "User",
        entityId: userId,
        meta: counts,
      },
      tx
    );
    return counts;
  });
}
