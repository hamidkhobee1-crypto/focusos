/**
 * Focus Mode service — refresh-safe because state lives in the database.
 * Idempotent start (resumes the existing ACTIVE session), stop writes a real
 * TimeEntry in a transaction and recomputes the task's cached actualMinutes.
 */

import { db } from "@/lib/db";
import { ApiError } from "@/lib/api/api-error";
import { writeAudit } from "@/lib/audit";

export interface FocusSessionDto {
  id: string;
  taskId: string;
  taskTitle: string;
  plannedMinutes: number;
  startedAt: string;
  elapsedSeconds: number;
}

async function recalcTaskActualMinutes(tx: Parameters<Parameters<typeof db.$transaction>[0]>[0], taskId: string) {
  const agg = await tx.timeEntry.aggregate({ where: { taskId }, _sum: { minutes: true } });
  await tx.task.update({ where: { id: taskId }, data: { actualMinutes: agg._sum.minutes ?? 0 } });
}

export async function startFocus(userId: string, taskId: string, plannedMinutes: number) {
  const existing = await db.focusSession.findFirst({
    where: { userId, status: "ACTIVE" },
    include: { task: { select: { id: true, title: true } } },
  });
  if (existing) {
    return { session: existing, resumed: true as const };
  }
  const task = await db.task.findFirst({ where: { id: taskId, userId } });
  if (!task) throw new ApiError(404, "TASK_NOT_FOUND", "وظیفه یافت نشد.");
  if (["DONE", "CANCELLED"].includes(task.status)) {
    throw new ApiError(400, "TASK_CLOSED", "وظیفه‌ی انجام‌شده یا لغوشده قابل اجرا نیست.");
  }
  const session = await db.$transaction(async (tx) => {
    const created = await tx.focusSession.create({
      data: { userId, taskId, plannedMinutes },
      include: { task: { select: { id: true, title: true } } },
    });
    if (task.status === "TODO") {
      await tx.task.update({ where: { id: taskId }, data: { status: "IN_PROGRESS" } });
    }
    return created;
  });
  await writeAudit({ userId, action: "focus.started", entity: "FocusSession", entityId: session.id });
  return { session, resumed: false as const };
}

export async function currentFocus(userId: string): Promise<FocusSessionDto | null> {
  const session = await db.focusSession.findFirst({
    where: { userId, status: "ACTIVE" },
    include: { task: { select: { id: true, title: true } } },
    orderBy: { startedAt: "desc" },
  });
  if (!session) return null;
  return toDto(session);
}

function toDto(session: {
  id: string;
  taskId: string;
  plannedMinutes: number;
  startedAt: Date;
  task: { id: string; title: string };
}): FocusSessionDto {
  return {
    id: session.id,
    taskId: session.taskId,
    taskTitle: session.task.title,
    plannedMinutes: session.plannedMinutes,
    startedAt: session.startedAt.toISOString(),
    elapsedSeconds: Math.max(0, Math.floor((Date.now() - session.startedAt.getTime()) / 1000)),
  };
}

export async function stopFocus(
  userId: string,
  input: { result: string; notes: string }
) {
  const session = await db.focusSession.findFirst({
    where: { userId, status: "ACTIVE" },
    include: { task: true },
  });
  if (!session) throw new ApiError(409, "NO_ACTIVE_SESSION", "جلسه‌ی تمرکز فعالی وجود ندارد.");
  const endedAt = new Date();
  const minutes = Math.max(
    1,
    Math.round((endedAt.getTime() - session.startedAt.getTime()) / 60000)
  );
  const result = await db.$transaction(async (tx) => {
    const updated = await tx.focusSession.update({
      where: { id: session.id },
      data: { status: "COMPLETED", endedAt, result: input.result, notes: input.notes },
    });
    const timeEntry = await tx.timeEntry.create({
      data: {
        userId,
        taskId: session.taskId,
        projectId: session.task.projectId,
        minutes,
        startedAt: session.startedAt,
        endedAt,
        source: "FOCUS",
        note: input.notes,
      },
    });
    await recalcTaskActualMinutes(tx, session.taskId);
    return { session: updated, timeEntry, minutes };
  });
  await writeAudit({
    userId,
    action: "focus.stopped",
    entity: "FocusSession",
    entityId: session.id,
    meta: { minutes },
  });
  return result;
}

export async function abandonFocus(userId: string) {
  const session = await db.focusSession.findFirst({
    where: { userId, status: "ACTIVE" },
  });
  if (!session) throw new ApiError(409, "NO_ACTIVE_SESSION", "جلسه‌ی تمرکز فعالی وجود ندارد.");
  await db.focusSession.update({
    where: { id: session.id },
    data: { status: "ABANDONED", endedAt: new Date() },
  });
  await writeAudit({
    userId,
    action: "focus.abandoned",
    entity: "FocusSession",
    entityId: session.id,
  });
  return { id: session.id };
}
