/**
 * AgentAction service — the COPILOT real approval flow (reconciliation wave
 * 0.27.1-E).
 *
 * The engine's COPILOT tier persists the day's suggestions as ONE PENDING
 * AgentAction row; this module is the user-owned decision surface:
 *   - list: the user's own rows, status-filterable, honest paging;
 *   - approve: a CAS flip PENDING→EXECUTED (a lost race answers the honest
 *     409 AGENT_STATE_CONCURRENT — approving twice can NEVER execute twice)
 *     followed by ONE transaction that lands the payload into today's plan
 *     (items created with source USER, order computed from max(order) inside
 *     the same transaction — the hardening-wave pattern, no read→write
 *     window);
 *   - reject: a CAS flip PENDING→REJECTED, zero plan writes.
 *
 * Ownership: every decision WRITE carries BOTH id and userId
 * (updateMany — the hardening-wave pattern), so a foreign id is simply not
 * found (404), never modified, and a check→act race can never touch another
 * user's row. Payload taskIds are re-validated against the user's own tasks
 * at execution time — a foreign or vanished taskId is dropped from the
 * executed item set (counted honestly in the audit), never linked.
 *
 * Kill-switch boundary: the fuse stops AUTONOMOUS agent writes. An
 * approve/reject is the USER's own explicit decision made in their own
 * session — it proceeds, and the audit row says so. Deliberate, documented.
 */

import { Prisma } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { ApiError } from "@/lib/api/api-error";
import { writeAudit } from "@/lib/audit";
import { dayStringInTz } from "@/lib/time";

const statusSchema = z.enum(["PENDING", "EXECUTED", "REJECTED"]).optional();

export async function listAgentActions(
  userId: string,
  query: { status?: "PENDING" | "EXECUTED" | "REJECTED"; page?: number; pageSize?: number }
) {
  const where = { userId, ...(query.status ? { status: query.status } : {}) };
  const page = Math.max(1, query.page ?? 1);
  const pageSize = Math.min(50, Math.max(1, query.pageSize ?? 20));
  const [rows, total, pendingCount] = await Promise.all([
    db.agentAction.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    db.agentAction.count({ where }),
    db.agentAction.count({ where: { userId, status: "PENDING" } }),
  ]);
  return {
    items: rows.map((row) => ({ ...row, payload: parsePayload(row.payloadJson) })),
    page,
    pageSize,
    total,
    pendingCount,
    hasMore: page * pageSize < total,
  };
}

export async function getAgentAction(userId: string, actionId: string) {
  const row = await db.agentAction.findFirst({ where: { id: actionId, userId } });
  if (!row) throw new ApiError(404, "AGENT_ACTION_NOT_FOUND", "اقدام ایجنت یافت نشد.");
  return { ...row, payload: parsePayload(row.payloadJson) };
}

/** Approve: CAS flip, then execute the payload into TODAY's plan exactly once. */
export async function approveAgentAction(userId: string, actionId: string, ip?: string) {
  // The CAS is ONE conditional update: only the row that is STILL pending
  // flips. A concurrent decision (double-click, second device) sees count 0
  // and gets the honest 409 — never a second execution.
  const flipped = await db.agentAction.updateMany({
    where: { id: actionId, userId, status: "PENDING" },
    data: { status: "EXECUTED", decidedAt: new Date() },
  });
  if (flipped.count === 0) {
    const exists = await db.agentAction.findFirst({ where: { id: actionId, userId }, select: { id: true } });
    if (!exists) throw new ApiError(404, "AGENT_ACTION_NOT_FOUND", "اقدام ایجنت یافت نشد.");
    throw new ApiError(409, "AGENT_STATE_CONCURRENT", "این اقدام قبلاً تصمیم‌گیری شده است.");
  }
  const row = await db.agentAction.findFirstOrThrow({ where: { id: actionId, userId } });
  const payload = parsePayload(row.payloadJson);
  const tz = (await db.userSettings.findUnique({ where: { userId }, select: { timezone: true } }))?.timezone ?? "UTC";
  const today = dayStringInTz(new Date(), tz);

  // Ownership re-validation at execution time: only the user's own tasks may
  // be linked; a foreign/vanished taskId drops out of the item set honestly.
  const taskIds = [...new Set(payload.map((s) => s.taskId).filter((id): id is string => Boolean(id)))];
  const ownedTasks = taskIds.length
    ? await db.task.findMany({ where: { userId, id: { in: taskIds } }, select: { id: true } })
    : [];
  const owned = new Set(ownedTasks.map((t) => t.id));
  const droppedTaskIds = taskIds.filter((id) => !owned.has(id));

  const planRow = await db.$transaction(async (tx) => {
    const plan = await tx.dailyPlan.upsert({
      where: { userId_date: { userId, date: today } },
      create: {
        userId,
        date: today,
        capacityMinutes:
          (await tx.userSettings.findUnique({ where: { userId }, select: { dailyCapacityMinutes: true } }))
            ?.dailyCapacityMinutes ?? 180,
      },
      update: {},
    });
    if (plan.isRestDay) {
      throw new ApiError(409, "REST_DAY", "روز استراحت است؛ ابتدا حالت استراحت را خاموش کنید.");
    }
    const agg = await tx.dailyPlanItem.aggregate({ where: { planId: plan.id }, _max: { order: true } });
    const base = agg._max.order ?? 0;
    let added = 0;
    let duplicatesAbsorbed = 0;
    for (let idx = 0; idx < payload.length; idx++) {
      const s = payload[idx]!;
      try {
        await tx.dailyPlanItem.create({
          data: {
            planId: plan.id,
            taskId: s.taskId && owned.has(s.taskId) ? s.taskId : null,
            title: s.title,
            plannedMinutes: s.plannedMinutes,
            order: base + 10 + idx,
            suggestionScore: s.score,
            reasonsJson: JSON.stringify(s.reasons ?? []),
            source: "USER",
          },
        });
        added += 1;
      } catch (error) {
        // Reconciliation wave 0.27.1-E: the (planId, taskId) unique index is
        // the idempotency authority — a concurrent write for the same task
        // between the CAS flip and this tx is «already planned»: absorbed
        // honestly, never a 500, never a duplicate row. The honest count
        // travels in the response and the audit row.
        if (!(error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002")) {
          throw error;
        }
        duplicatesAbsorbed += 1;
      }
    }
    return { planId: plan.id, added, duplicatesAbsorbed };
  });

  await writeAudit({
    userId,
    action: "agent.action_approved",
    entity: "AgentAction",
    entityId: actionId,
    meta: {
      date: today,
      planId: planRow.planId,
      items: planRow.added,
      duplicatesAbsorbed: planRow.duplicatesAbsorbed,
      droppedTaskIds,
      // The decision boundary, recorded where reviewers look:
      killSwitchScope: "user_initiated",
    },
    ip,
  });
  return {
    approved: true,
    date: today,
    itemsAdded: planRow.added,
    duplicatesAbsorbed: planRow.duplicatesAbsorbed,
    droppedTaskIds,
    planId: planRow.planId,
  };
}

/** Reject: CAS flip only — zero plan writes. */
export async function rejectAgentAction(userId: string, actionId: string, ip?: string) {
  const flipped = await db.agentAction.updateMany({
    where: { id: actionId, userId, status: "PENDING" },
    data: { status: "REJECTED", decidedAt: new Date() },
  });
  if (flipped.count === 0) {
    const exists = await db.agentAction.findFirst({ where: { id: actionId, userId }, select: { id: true } });
    if (!exists) throw new ApiError(404, "AGENT_ACTION_NOT_FOUND", "اقدام ایجنت یافت نشد.");
    throw new ApiError(409, "AGENT_STATE_CONCURRENT", "این اقدام قبلاً تصمیم‌گیری شده است.");
  }
  await writeAudit({
    userId,
    action: "agent.action_rejected",
    entity: "AgentAction",
    entityId: actionId,
    meta: {},
    ip,
  });
  return { rejected: true };
}

const payloadSchema = z.array(
  z.object({
    taskId: z.string().optional(),
    title: z.string(),
    plannedMinutes: z.number().int().min(5).max(600),
    score: z.number(),
    reasons: z.array(z.string()).default([]),
  })
);

/** Parse the stored payload defensively: malformed storage yields an honest empty list, never a crash. */
function parsePayload(raw: string): Array<{ taskId?: string; title: string; plannedMinutes: number; score: number; reasons: string[] }> {
  try {
    const parsed: unknown = JSON.parse(raw);
    const result = payloadSchema.safeParse(parsed);
    return result.success ? result.data : [];
  } catch {
    return [];
  }
}
