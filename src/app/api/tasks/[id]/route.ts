// GET/PATCH/DELETE /api/tasks/[id] — task detail, update (DONE blocked via complete endpoint) or delete.

import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { clientIp } from "@/lib/api/origin";
import { taskUpdateSchema } from "@/lib/validation/schemas";
import { deleteTask } from "@/modules/execution/tasks";
import { db } from "@/lib/db";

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
  const updated = await db.task.update({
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
      ...(body.acceptanceCriteria !== undefined ? { acceptanceCriteria: body.acceptanceCriteria } : {}),
      ...(body.notes !== undefined ? { notes: body.notes } : {}),
      ...(body.status !== undefined ? { status: body.status } : {}),
    },
  });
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
