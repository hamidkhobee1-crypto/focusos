/**
 * Task completion enforces the "real progress" rule: a task can only be DONE
 * when its acceptance criteria are recorded (and its checklist, if any, is
 * fully ticked). Optional evidence note/url is attached on completion.
 */

import { db } from "@/lib/db";
import { ApiError } from "@/lib/api/api-error";
import { writeAudit } from "@/lib/audit";
import { autoResolveForTask } from "@/modules/execution/pauses";
import { autoCloseForTask } from "@/modules/execution/attempts";

async function recalcActualMinutes(
  tx: Parameters<Parameters<typeof db.$transaction>[0]>[0],
  taskId: string
) {
  const agg = await tx.timeEntry.aggregate({ where: { taskId }, _sum: { minutes: true } });
  await tx.task.update({ where: { id: taskId }, data: { actualMinutes: agg._sum.minutes ?? 0 } });
}

export { recalcActualMinutes };

export async function completeTask(
  userId: string,
  taskId: string,
  evidence?: { note?: string; url?: string },
  ip?: string
) {
  const result = await db.$transaction(async (tx) => {
    const task = await tx.task.findFirst({ where: { id: taskId, userId } });
    if (!task) throw new ApiError(404, "TASK_NOT_FOUND", "وظیفه یافت نشد.");
    if (task.status === "DONE") {
      // Idempotent: completing an already-done task is a no-op success.
      return { task, evidenceCreated: false, alreadyDone: true as const };
    }
    if (!task.acceptanceCriteria.trim()) {
      throw new ApiError(
        400,
        "ACCEPTANCE_MISSING",
        "برای تکمیل واقعی، معیار پذیرش وظیفه باید ثبت شده باشد."
      );
    }
    const openChecklist = await tx.taskChecklist.count({
      where: { taskId, done: false },
    });
    if (openChecklist > 0) {
      throw new ApiError(
        400,
        "CHECKLIST_INCOMPLETE",
        `${openChecklist} مورد از چک‌لیست این وظیفه هنوز انجام نشده است.`
      );
    }
    let evidenceCreated = false;
    if (evidence && (evidence.note?.trim() || evidence.url?.trim())) {
      await tx.evidence.create({
        data: {
          userId,
          taskId,
          projectId: task.projectId,
          type: evidence.url ? "LINK" : "NOTE",
          title: `شواهد تکمیل: ${task.title}`.slice(0, 200),
          url: evidence.url?.trim() || null,
          content: evidence.note?.trim() ?? "",
        },
      });
      evidenceCreated = true;
    }
    const updated = await tx.task.update({
      where: { id: taskId },
      data: { status: "DONE", completedAt: new Date() },
    });
    // Wave #80 invariant: no OPEN pause record outlives a closed task —
    // completing the real flow (acceptance criteria + checklist, never the
    // ledger) auto-resolves the ledger row as COMPLETED.
    await autoResolveForTask(tx, taskId, "COMPLETED");
    // Wave #82 invariant: no OPEN strategy attempt outlives a closed task —
    // the attempt ledger narrates, the real completion flow decides.
    await autoCloseForTask(tx, taskId);
    return { task: updated, evidenceCreated, alreadyDone: false as const };
  });
  // Audit AFTER the transaction commits.
  await writeAudit({
    userId,
    action: "task.completed",
    entity: "Task",
    entityId: taskId,
    meta: { evidenceCreated: result.evidenceCreated },
    ip,
  });
  return result;
}

export async function deleteTask(userId: string, taskId: string, ip?: string) {
  const task = await db.task.findFirst({ where: { id: taskId, userId } });
  if (!task) throw new ApiError(404, "TASK_NOT_FOUND", "وظیفه یافت نشد.");
  await db.$transaction(async (tx) => {
    // Dependencies referencing this task are removed with it (cascade), and
    // the deletion is irreversible only for the task row — time entries are
    // preserved via cascade? No: TimeEntry.taskId cascades on task delete.
    // To honor "no silent data loss", hard delete is audited and time entries
    // of this task are deleted with it (documented policy).
    await tx.task.delete({ where: { id: taskId } });
  });
  await writeAudit({ userId, action: "task.deleted", entity: "Task", entityId: taskId, ip });
  return { id: taskId };
}

export async function recalcForUser(userId: string, taskId: string) {
  const task = await db.task.findFirst({ where: { id: taskId, userId } });
  if (!task) throw new ApiError(404, "TASK_NOT_FOUND", "وظیفه یافت نشد.");
  await db.$transaction(async (tx) => {
    await recalcActualMinutes(tx, taskId);
  });
  return { id: taskId };
}
