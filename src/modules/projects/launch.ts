/**
 * Post-launch module (wave #65 — «بعد از ساخت»).
 *
 * The philosophy, unchanged: FocusOS is an execution system, not a notebook —
 * the story does not end when the build ends. This module turns the
 * post-build phase (income & sales, marketing & advertising, critique &
 * the defense-meeting structure, the continue/stop question, defect-fixing
 * & efficiency work and the honest competitive strategy) into small,
 * recorded, answerable items on the SAME single project.
 *
 * The three laws, enforced here by construction:
 *  - تک‌پروژه‌ای بمانید: every item hangs off exactly one owned project.
 *  - بر داده تصمیم بگیرید: getLaunchOverview aggregates ONLY numbers that
 *    already exist in the ledger (tasks / finance / evidence / risks /
 *    linked idea score) via the real summarizeFinance engine — it never
 *    invents or estimates a metric.
 *  - هیچ‌چیز بی‌جواب نمی‌ماند: every weakness/stop-question item is expected
 *    to carry an «action» (the fix path); the overview counts the ones that
 *    stay empty so the UI can flag them loudly instead of burying them.
 */

import { db } from "@/lib/db";
import { ApiError } from "@/lib/api/api-error";
import { writeAudit } from "@/lib/audit";
import { summarizeFinance } from "@/modules/finance/calc";
import { stanceKindError } from "@/lib/validation/schemas";

export interface LaunchStats {
  tasksTotal: number;
  tasksDone: number;
  evidenceCount: number;
  openRisks: number;
  openCritiques: number;
  unanswered: number;
  receivedRevenue: number;
  pendingReceivables: number;
  estimatedRevenue: number;
  potentialRevenue: number;
  actualExpenses: number;
  netProfit: number;
  ideaScore: number | null;
  ideaTitle: string | null;
}

/** Stances that are legally "unanswered" while their action stays empty. */
const UNANSWERED_STANCES = ["WEAKNESS", "THREAT", "WHY_STOP", "QUESTION"];

async function requireProject(userId: string, projectId: string) {
  const project = await db.project.findFirst({
    where: { id: projectId, userId },
    select: { id: true, title: true, ideaId: true, status: true, launchedAt: true },
  });
  if (!project) throw new ApiError(404, "PROJECT_NOT_FOUND", "پروژه یافت نشد.");
  return project;
}

/** Real, ledger-only numbers for the defense-meeting agenda. */
export async function getLaunchOverview(userId: string, projectId: string) {
  const project = await requireProject(userId, projectId);
  const [tasks, evidenceCount, openRiskCount, transactions, items, ideaScoreRow] = await Promise.all([
    db.task.findMany({ where: { projectId, userId }, select: { status: true } }),
    db.evidence.count({ where: { projectId, userId } }),
    db.risk.count({ where: { projectId, userId, status: { in: ["OPEN", "MONITORING"] } } }),
    db.financialTransaction.findMany({
      where: { projectId, userId },
      select: { type: true, status: true, kind: true, amount: true },
    }),
    db.launchItem.findMany({ where: { projectId, userId }, orderBy: { createdAt: "asc" } }),
    project.ideaId
      ? db.ideaScore.findFirst({
          where: { ideaId: project.ideaId, userId },
          orderBy: { createdAt: "desc" },
          select: { finalScore: true, idea: { select: { title: true } } },
        })
      : Promise.resolve(null),
  ]);

  // SQLite columns are String at the driver level; the six-way engine expects
  // the documented unions — cast at this single edge (same as the finance route).
  const finance = summarizeFinance(
    transactions.map((t) => ({
      type: t.type as "INCOME" | "EXPENSE",
      status: t.status as "PENDING" | "COMPLETED",
      kind: (t.kind ?? undefined) as "ACTUAL" | "ESTIMATED" | "POTENTIAL" | undefined,
      amount: t.amount,
    }))
  );
  const tasksDone = tasks.filter((t) => t.status === "DONE").length;
  const openCritiques = items.filter((i) => i.kind === "CRITIQUE" && i.status === "OPEN").length;
  const unanswered = items.filter(
    (i) =>
      i.status === "OPEN" &&
      UNANSWERED_STANCES.includes(i.stance) &&
      !i.action.trim()
  ).length;

  const stats: LaunchStats = {
    tasksTotal: tasks.length,
    tasksDone,
    evidenceCount,
    openRisks: openRiskCount,
    openCritiques,
    unanswered,
    receivedRevenue: finance.receivedRevenue,
    pendingReceivables: finance.pendingReceivables,
    estimatedRevenue: finance.estimatedRevenue,
    potentialRevenue: finance.potentialRevenue,
    actualExpenses: finance.actualExpenses,
    netProfit: finance.netProfit,
    ideaScore: ideaScoreRow?.finalScore ?? null,
    ideaTitle: ideaScoreRow?.idea?.title ?? null,
  };

  return { project, items, stats };
}

export interface LaunchItemInput {
  kind: string;
  stance: string;
  title: string;
  detail: string;
  action: string;
  sourceUrl?: string | null;
}

export async function createLaunchItem(
  userId: string,
  projectId: string,
  input: LaunchItemInput,
  ip?: string
) {
  await requireProject(userId, projectId);
  const item = await db.launchItem.create({
    data: {
      userId,
      projectId,
      kind: input.kind,
      stance: input.stance,
      title: input.title,
      detail: input.detail,
      action: input.action,
      sourceUrl: input.sourceUrl?.trim() ? input.sourceUrl.trim() : null,
    },
  });
  await writeAudit({
    userId,
    action: "launch_item.created",
    entity: "LaunchItem",
    entityId: item.id,
    meta: { projectId, kind: item.kind, stance: item.stance },
    ip,
  });
  return item;
}

export async function updateLaunchItem(
  userId: string,
  projectId: string,
  itemId: string,
  input: Partial<LaunchItemInput> & { status?: string },
  ip?: string
) {
  const existing = await db.launchItem.findFirst({
    where: { id: itemId, projectId, userId },
  });
  if (!existing) throw new ApiError(404, "LAUNCH_ITEM_NOT_FOUND", "مورد پس از انتشار یافت نشد.");
  // kind/stance consistency is re-checked on the MERGED result so a PATCH
  // cannot smuggle an invalid pair past the create-time validation.
  const mergedKind = input.kind ?? existing.kind;
  const mergedStance = input.stance ?? existing.stance;
  const stanceErr = stanceKindError(mergedKind, mergedStance);
  if (stanceErr) throw new ApiError(400, "INVALID_STANCE", stanceErr);

  const item = await db.launchItem.update({
    where: { id: itemId },
    data: {
      ...(input.kind !== undefined ? { kind: input.kind } : {}),
      ...(input.stance !== undefined ? { stance: input.stance } : {}),
      ...(input.title !== undefined ? { title: input.title } : {}),
      ...(input.detail !== undefined ? { detail: input.detail } : {}),
      ...(input.action !== undefined ? { action: input.action } : {}),
      ...(input.status !== undefined ? { status: input.status } : {}),
      ...(input.sourceUrl !== undefined
        ? { sourceUrl: input.sourceUrl && input.sourceUrl.trim() ? input.sourceUrl.trim() : null }
        : {}),
    },
  });
  await writeAudit({
    userId,
    action: "launch_item.updated",
    entity: "LaunchItem",
    entityId: itemId,
    meta: { projectId, status: item.status },
    ip,
  });
  return item;
}

export async function deleteLaunchItem(
  userId: string,
  projectId: string,
  itemId: string,
  ip?: string
) {
  const existing = await db.launchItem.findFirst({
    where: { id: itemId, projectId, userId },
    select: { id: true, title: true },
  });
  if (!existing) throw new ApiError(404, "LAUNCH_ITEM_NOT_FOUND", "مورد پس از انتشار یافت نشد.");
  await db.launchItem.delete({ where: { id: itemId } });
  await writeAudit({
    userId,
    action: "launch_item.deleted",
    entity: "LaunchItem",
    entityId: itemId,
    meta: { projectId },
    ip,
  });
  return { deleted: true };
}
