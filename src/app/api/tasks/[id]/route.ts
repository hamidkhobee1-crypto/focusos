// GET/PATCH/DELETE /api/tasks/[id] — task detail, update (DONE blocked via complete endpoint) or delete.

import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { clientIp } from "@/lib/api/origin";
import { taskUpdateSchema } from "@/lib/validation/schemas";
import { requireOwnedKeyResult } from "@/modules/objectives/service";
import { deleteTask } from "@/modules/execution/tasks";
import { autoResolveForTask } from "@/modules/execution/pauses";
import { autoCloseForTask, ensureAutoOpenedAttempt } from "@/modules/execution/attempts";
import { writeAudit } from "@/lib/audit";
import { db } from "@/lib/db";

/** Wave #80 — the pause audit fires after the route's transaction commits. */
async function writePauseAudit(userId: string, pauseRecordId: string, ip?: string): Promise<void> {
  await writeAudit({
    userId,
    action: "pause.created",
    entity: "PauseRecord",
    entityId: pauseRecordId,
    meta: { kind: "TASK_PAUSE" },
    ip,
  });
}

export const GET = withApi<{ id: string }>({ auth: true }, async ({ params, user }) => {
  if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
  const { id } = params;
  const task = await db.task.findFirst({
    where: { id, userId: user.id },
    include: {
      checklist: { orderBy: [{ order: "asc" }, { createdAt: "asc" }] },
      dependencies: { include: { dependsOn: { select: { id: true, title: true, status: true } } } },
      dependents: { include: { task: { select: { id: true, title: true, status: true } } } },
      timeEntries: { orderBy: { startedAt: "desc" }, take: 20 },
    },
  });
  if (!task) throw new ApiError(404, "TASK_NOT_FOUND", "وظیفه یافت نشد.");
  return jsonOk({ task });
});

export const PATCH = withApi<{ id: string }>(
  { auth: true, rateLimit: { max: 60, windowMs: 60_000, key: "tasks" } },
  async ({ req, params, user }) => {
  if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
  const { id } = params;
  const body = taskUpdateSchema.parse(await req.json());
  const task = await db.task.findFirst({ where: { id, userId: user.id } });
  if (!task) throw new ApiError(404, "TASK_NOT_FOUND", "وظیفه یافت نشد.");
  if (body.status === "DONE") {
    throw new ApiError(
      400,
      "USE_COMPLETE_ENDPOINT",
      "تکمیل وظیفه فقط از طریق دکمه‌ی تکمیل با معیار پذیرش انجام می‌شود."
    );
  }
  // Wave #80 — pause-ledger enforcement (backend, not a hidden button):
  // moving a task INTO BLOCKED requires the structured pause fields, and the
  // reason/nextAction live in the ledger — the task state alone is not the
  // resume point. Leaving BLOCKED resolves the OPEN records (RESUMED for
  // IN_PROGRESS/REVIEW, RESCHEDULED for TODO). CANCELLED resolves them too.
  const wasBlocked = task.status === "BLOCKED";
  const becomesBlocked = body.status === "BLOCKED";
  if (becomesBlocked && !wasBlocked) {
    if (!body.pauseCategory || !body.pauseReason || !body.pauseNextAction) {
      throw new ApiError(
        400,
        "PAUSE_FIELDS_REQUIRED",
        "توقف وظیفه بدون ثبت دلیل، دسته‌بندی و اقدام بعدی انجام نمی‌شود."
      );
    }
  }
  if (body.milestoneId) {
    const milestone = await db.projectMilestone.findFirst({
      where: { id: body.milestoneId, projectId: task.projectId, userId: user.id },
      select: { id: true },
    });
    if (!milestone) throw new ApiError(404, "MILESTONE_NOT_FOUND", "نگاه‌بند یافت نشد.");
  }
  if (body.phaseId) {
    const phase = await db.projectPhase.findFirst({
      where: { id: body.phaseId, projectId: task.projectId, userId: user.id },
      select: { id: true },
    });
    if (!phase) throw new ApiError(404, "PHASE_NOT_FOUND", "فاز یافت نشد.");
  }
  // Wave 0.27.0-B — a KR link (set or cleared) must reference the user's OWN
  // key result; clearing (null) skips the lookup.
  if (body.keyResultId) {
    await requireOwnedKeyResult(user.id, body.keyResultId);
  }
  let createdPauseId: string | null = null;
  const updated = await db.$transaction(async (tx) => {
    const patched = await tx.task.update({
      where: { id },
      data: {
        ...(body.title !== undefined ? { title: body.title } : {}),
        ...(body.description !== undefined ? { description: body.description } : {}),
        ...(body.priority !== undefined ? { priority: body.priority } : {}),
        ...(body.estimatedMinutes !== undefined ? { estimatedMinutes: body.estimatedMinutes } : {}),
        ...(body.startDate !== undefined
          ? { startDate: body.startDate ? new Date(body.startDate) : null }
          : {}),
        ...(body.dueDate !== undefined ? { dueDate: body.dueDate ? new Date(body.dueDate) : null } : {}),
        ...(body.milestoneId !== undefined ? { milestoneId: body.milestoneId } : {}),
        ...(body.phaseId !== undefined ? { phaseId: body.phaseId } : {}),
        ...(body.keyResultId !== undefined ? { keyResultId: body.keyResultId } : {}),
        ...(body.acceptanceCriteria !== undefined ? { acceptanceCriteria: body.acceptanceCriteria } : {}),
        ...(body.notes !== undefined ? { notes: body.notes } : {}),
        ...(body.status !== undefined ? { status: body.status } : {}),
      },
    });
    // Same transaction — the ledger row and the task state land atomically.
    if (becomesBlocked && !wasBlocked) {
      const created = await tx.pauseRecord.create({
        data: {
          userId: user.id,
          taskId: id,
          projectId: task.projectId,
          kind: "TASK_PAUSE",
          category: body.pauseCategory!,
          reason: body.pauseReason!,
          nextAction: body.pauseNextAction!,
        },
        select: { id: true },
      });
      createdPauseId = created.id;
    }
    if (wasBlocked && body.status !== undefined && !becomesBlocked && body.status !== "DONE") {
      await autoResolveForTask(
        tx,
        id,
        body.status === "CANCELLED" ? "CANCELLED" : "RESUMED"
      );
    }
    // Wave #82 invariant: cancelling the task closes its OPEN strategy
    // attempts honestly (outcome never measured) — the ledger never outlives
    // a closed task.
    if (body.status === "CANCELLED") {
      await autoCloseForTask(tx, id);
    }
    // Wave #84 — «استفادهٔ واقعی از اجرا و یادگیری برای انباشت دادهٔ حقیقی»:
    // a genuine transition INTO IN_PROGRESS records itself in the ledger —
    // one factual auto attempt (same transaction, same atomicity as the
    // pause-ledger write above). No cap enforcement (a record of real work,
    // not a strategy choice); the one-OPEN invariant is kept idempotently.
    if (body.status === "IN_PROGRESS" && task.status !== "IN_PROGRESS") {
      await ensureAutoOpenedAttempt(tx, user.id, patched);
    }
    return patched;
  });
  if (becomesBlocked && !wasBlocked && createdPauseId) {
    await writePauseAudit(user.id, createdPauseId, clientIp(req));
  }
  return jsonOk({ task: updated });
});

export const DELETE = withApi<{ id: string }>(
  { auth: true, rateLimit: { max: 60, windowMs: 60_000, key: "tasks" } },
  async ({ req, params, user }) => {
  if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
  const { id } = params;
  await deleteTask(user.id, id, clientIp(req));
  return jsonOk({ deleted: true });
});
