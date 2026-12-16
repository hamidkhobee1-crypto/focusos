/**
 * Wave #80 — «دفتر توقف‌ها» (Pause Intelligence — the Recovery Engine).
 *
 * The owner's product review named this the differentiating core: a pause
 * is never silent. Every stop records WHY (mandatory reason), WHAT KIND
 * (category), and HOW WORK RESUMES (mandatory next action) — and every
 * stale pause is reminded through the wave-#76 sweep until the user
 * resolves it. Two entry paths share ONE ledger:
 *   - TASK_PAUSE: an open task deliberately paused. Backend-enforced: the
 *     reason fields live on the API contract — hiding the button would not
 *     be enforcement (the review's explicit note). The task goes BLOCKED.
 *   - FOCUS_INTERRUPT: abandoning an ACTIVE focus session. Abandoned
 *     sessions still never write a TimeEntry (no time is ever counted for
 *     an abandoned session — the honest rule from the focus module's DNA).
 *
 * Invariants (each pinned by tests):
 *   - A paused task's OPEN record resolves when the task leaves BLOCKED
 *     (RESUMED / RESCHEDULED) or closes (COMPLETED / CANCELLED) — no OPEN
 *     record ever outlives a closed task.
 *   - Resolutions map to real task transitions: RESUMED → IN_PROGRESS,
 *     RESCHEDULED → TODO (+ optional fresh dueDate), CANCELLED → CANCELLED.
 *     A task's own completion rule (acceptance criteria, checklist) is
 *     NEVER bypassed by the ledger: resolving COMPLETED is not a thing —
 *     the user completes the task through the real flow, which then
 *     auto-resolves the record. The ledger narrates; the engine decides.
 *   - Every write is audited; every count surfaced is real.
 */

import { db } from "@/lib/db";
import { ApiError } from "@/lib/api/api-error";
import { writeAudit } from "@/lib/audit";
import {
  PAUSE_CATEGORIES,
  PAUSE_KINDS,
  PAUSE_RESOLUTIONS,
  PAUSE_CATEGORY_LABELS,
  PAUSE_RESOLUTION_LABELS,
  type PauseCategory,
  type PauseKind,
  type PauseResolution,
} from "@/lib/pause-constants";

export { PAUSE_CATEGORIES, PAUSE_KINDS, PAUSE_RESOLUTIONS, PAUSE_CATEGORY_LABELS, PAUSE_RESOLUTION_LABELS };
export type { PauseCategory, PauseKind, PauseResolution };

/** Task statuses that can legitimately be paused. */
const PAUSABLE_STATUSES = ["TODO", "IN_PROGRESS", "REVIEW", "BLOCKED"] as const;

export interface CreatePauseInput {
  category: PauseCategory;
  reason: string;
  nextAction: string;
}

export interface PauseRecordDto {
  id: string;
  taskId: string;
  taskTitle: string;
  projectId: string;
  kind: PauseKind;
  category: PauseCategory;
  reason: string;
  nextAction: string;
  pausedAt: string;
  resolvedAt: string | null;
  resolution: PauseResolution | null;
  /** minutes between pausedAt and resolvedAt — null while OPEN (never a guess). */
  pausedMinutes: number | null;
  focusSessionId: string | null;
}

function clean(value: string): string {
  return value.trim().slice(0, 2000);
}

function validateFields(input: { category: string; reason: string; nextAction: string }): {
  category: PauseCategory;
  reason: string;
  nextAction: string;
} {
  if (!(PAUSE_CATEGORIES as readonly string[]).includes(input.category)) {
    throw new ApiError(400, "INVALID_CATEGORY", "دسته‌بندی توقف معتبر نیست.");
  }
  const reason = clean(input.reason);
  const nextAction = clean(input.nextAction);
  if (!reason) {
    throw new ApiError(400, "PAUSE_REASON_REQUIRED", "ثبت دلیل توقف اجباری است — توقف بی‌دلیل ثبت نمی‌شود.");
  }
  if (!nextAction) {
    throw new ApiError(
      400,
      "NEXT_ACTION_REQUIRED",
      "اقدام بعدی برای ادامهٔ کار اجباری است — راه بازگشت را بنویسید."
    );
  }
  return { category: input.category as PauseCategory, reason, nextAction };
}

function toDto(row: {
  id: string;
  taskId: string;
  projectId: string;
  kind: string;
  category: string;
  reason: string;
  nextAction: string;
  pausedAt: Date;
  resolvedAt: Date | null;
  resolution: string | null;
  focusSessionId: string | null;
  task: { title: string };
}): PauseRecordDto {
  return {
    id: row.id,
    taskId: row.taskId,
    taskTitle: row.task.title,
    projectId: row.projectId,
    kind: row.kind as PauseKind,
    category: row.category as PauseCategory,
    reason: row.reason,
    nextAction: row.nextAction,
    pausedAt: row.pausedAt.toISOString(),
    resolvedAt: row.resolvedAt ? row.resolvedAt.toISOString() : null,
    resolution: (row.resolution as PauseResolution | null) ?? null,
    pausedMinutes:
      row.resolvedAt !== null
        ? Math.max(1, Math.round((row.resolvedAt.getTime() - row.pausedAt.getTime()) / 60000))
        : null,
    focusSessionId: row.focusSessionId,
  };
}

/**
 * Pause an OPEN task with a mandatory reason — the backend enforcement the
 * product review demanded. The task goes BLOCKED (its state is saved: the
 * record IS the resume point — reason + next action + when it happened).
 */
export async function createTaskPause(
  userId: string,
  taskId: string,
  input: { category: string; reason: string; nextAction: string },
  ip?: string
): Promise<PauseRecordDto> {
  const fields = validateFields(input);
  const result = await db.$transaction(async (tx) => {
    const task = await tx.task.findFirst({ where: { id: taskId, userId } });
    if (!task) throw new ApiError(404, "TASK_NOT_FOUND", "وظیفه یافت نشد.");
    if (!(PAUSABLE_STATUSES as readonly string[]).includes(task.status)) {
      throw new ApiError(400, "TASK_CLOSED", "وظیفهٔ انجام‌شده یا لغوشده قابل توقف نیست.");
    }
    const created = await tx.pauseRecord.create({
      data: {
        userId,
        taskId,
        projectId: task.projectId,
        kind: "TASK_PAUSE",
        category: fields.category,
        reason: fields.reason,
        nextAction: fields.nextAction,
      },
      include: { task: { select: { title: true } } },
    });
    await tx.task.update({ where: { id: taskId }, data: { status: "BLOCKED" } });
    return created;
  });
  await writeAudit({
    userId,
    action: "pause.created",
    entity: "PauseRecord",
    entityId: result.id,
    meta: { kind: "TASK_PAUSE", category: fields.category },
    ip,
  });
  return toDto(result);
}

/**
 * Abandon the ACTIVE focus session WITH a mandatory structured reason —
 * the «توقف اجباری همراه با دلیل» of the review's phase-1 core. The honest
 * money rule is untouched: an abandoned session writes NO TimeEntry, and
 * its real wall time is preserved on the session row only.
 */
export async function interruptFocus(
  userId: string,
  input: { category: string; reason: string; nextAction: string },
  ip?: string
): Promise<PauseRecordDto> {
  const fields = validateFields(input);
  const result = await db.$transaction(async (tx) => {
    const session = await tx.focusSession.findFirst({
      where: { userId, status: "ACTIVE" },
      include: { task: { select: { id: true, title: true, projectId: true } } },
    });
    if (!session) throw new ApiError(409, "NO_ACTIVE_SESSION", "جلسه‌ی تمرکز فعالی وجود ندارد.");
    await tx.focusSession.update({
      where: { id: session.id },
      data: { status: "ABANDONED", endedAt: new Date() },
    });
    const created = await tx.pauseRecord.create({
      data: {
        userId,
        taskId: session.taskId,
        projectId: session.task.projectId,
        kind: "FOCUS_INTERRUPT",
        category: fields.category,
        reason: fields.reason,
        nextAction: fields.nextAction,
        focusSessionId: session.id,
      },
      include: { task: { select: { title: true } } },
    });
    return created;
  });
  await writeAudit({
    userId,
    action: "focus.abandoned",
    entity: "FocusSession",
    entityId: result.focusSessionId ?? undefined,
    meta: { pauseRecordId: result.id },
    ip,
  });
  await writeAudit({
    userId,
    action: "pause.created",
    entity: "PauseRecord",
    entityId: result.id,
    meta: { kind: "FOCUS_INTERRUPT", category: fields.category },
    ip,
  });
  return toDto(result);
}

/** Resolve how the pause ended — the record keeps the honest duration. */
export async function resolvePause(
  userId: string,
  recordId: string,
  input: { resolution: PauseResolution; dueDate?: string | null },
  ip?: string
): Promise<PauseRecordDto> {
  if (!(PAUSE_RESOLUTIONS as readonly string[]).includes(input.resolution)) {
    throw new ApiError(400, "INVALID_RESOLUTION", "نوع تعیین تکلیف معتبر نیست.");
  }
  const dueDate =
    input.resolution === "RESCHEDULED" && input.dueDate
      ? new Date(input.dueDate)
      : null;
  if (input.resolution === "RESCHEDULED" && input.dueDate && Number.isNaN(dueDate?.getTime())) {
    throw new ApiError(400, "INVALID_DUE_DATE", "تاریخ جدید نامعتبر است.");
  }

  const result = await db.$transaction(async (tx) => {
    const record = await tx.pauseRecord.findFirst({
      where: { id: recordId, userId },
      include: { task: { select: { id: true, title: true, status: true } } },
    });
    if (!record) throw new ApiError(404, "PAUSE_NOT_FOUND", "رکورد توقف یافت نشد.");
    if (record.resolvedAt) {
      throw new ApiError(409, "ALREADY_RESOLVED", "این رکورد قبلاً تعیین تکلیف شده است.");
    }
    const resolvedAt = new Date();
    const updated = await tx.pauseRecord.update({
      where: { id: record.id },
      data: { resolvedAt, resolution: input.resolution },
      include: { task: { select: { title: true } } },
    });
    // The task transition mirrors the resolution — only when the task is
    // still open (a record can never resurrect a DONE/CANCELLED task).
    if (["TODO", "IN_PROGRESS", "REVIEW", "BLOCKED"].includes(record.task.status)) {
      if (input.resolution === "RESUMED") {
        await tx.task.update({ where: { id: record.taskId }, data: { status: "IN_PROGRESS" } });
      } else if (input.resolution === "RESCHEDULED") {
        await tx.task.update({
          where: { id: record.taskId },
          data: {
            status: "TODO",
            ...(dueDate ? { dueDate } : {}),
          },
        });
      } else if (input.resolution === "CANCELLED") {
        await tx.task.update({ where: { id: record.taskId }, data: { status: "CANCELLED" } });
      }
    }
    return updated;
  });
  await writeAudit({
    userId,
    action: "pause.resolved",
    entity: "PauseRecord",
    entityId: result.id,
    meta: { resolution: input.resolution },
    ip,
  });
  return toDto(result);
}

/**
 * Data hygiene invariant: an OPEN record never outlives a closed task.
 * Called INSIDE the completing/cancelling/leaving-BLOCKED transaction with
 * the same tx. COMPLETED (the real completion flow), CANCELLED (the task
 * was cancelled), RESUMED (the task left BLOCKED back into an open status).
 */
export async function autoResolveForTask(
  tx: Parameters<Parameters<typeof db.$transaction>[0]>[0],
  taskId: string,
  resolution: "COMPLETED" | "CANCELLED" | "RESUMED"
): Promise<number> {
  const open = await tx.pauseRecord.findMany({
    where: { taskId, resolvedAt: null },
    select: { id: true },
  });
  if (open.length > 0) {
    await tx.pauseRecord.updateMany({
      where: { taskId, resolvedAt: null },
      data: { resolvedAt: new Date(), resolution },
    });
  }
  return open.length;
}

export interface PauseListDto {
  records: PauseRecordDto[];
  openCount: number;
  page: number;
  pageSize: number;
  hasMore: boolean;
}

const LIST_TAKE = 20;

export async function listPauses(
  userId: string,
  filter: { status?: "OPEN" | "RESOLVED"; category?: string; page?: number } = {}
): Promise<PauseListDto> {
  const page = Math.max(1, Math.floor(filter.page ?? 1));
  const where = {
    userId,
    ...(filter.status === "OPEN" ? { resolvedAt: null } : {}),
    ...(filter.status === "RESOLVED" ? { resolvedAt: { not: null } } : {}),
    ...(filter.category && (PAUSE_CATEGORIES as readonly string[]).includes(filter.category)
      ? { category: filter.category }
      : {}),
  };
  const [rows, total, openCount] = await Promise.all([
    db.pauseRecord.findMany({
      where,
      include: { task: { select: { title: true } } },
      orderBy: [{ resolvedAt: "desc" }, { pausedAt: "desc" }],
      skip: (page - 1) * LIST_TAKE,
      take: LIST_TAKE,
    }),
    db.pauseRecord.count({ where }),
    db.pauseRecord.count({ where: { userId, resolvedAt: null } }),
  ]);
  return {
    records: rows.map(toDto),
    openCount,
    page,
    pageSize: LIST_TAKE,
    hasMore: page * LIST_TAKE < total,
  };
}
