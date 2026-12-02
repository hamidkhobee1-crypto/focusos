// GET/POST /api/tasks — filter/sort tasks (priority weight, dueDate) or create one in an owned project.

import { z } from "zod";
import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { withHasMore } from "@/lib/api/pagination";
import { idString, taskCreateSchema, taskPriority, taskStatus } from "@/lib/validation/schemas";
import { db } from "@/lib/db";

const listQuerySchema = z.object({
  projectId: idString.optional(),
  status: taskStatus.optional(),
  priority: taskPriority.optional(),
  milestoneId: idString.optional(),
  q: z.string().trim().max(200).optional(),
});

const PRIORITY_ORDER: Record<string, number> = { CRITICAL: 0, HIGH: 1, MEDIUM: 2, LOW: 3 };

export const GET = withApi({ auth: true }, async ({ req, user }) => {
  if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
  const query = listQuerySchema.parse(Object.fromEntries(req.nextUrl.searchParams));
  const rows = await db.task.findMany({
    where: {
      userId: user.id,
      ...(query.projectId ? { projectId: query.projectId } : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(query.priority ? { priority: query.priority } : {}),
      ...(query.milestoneId ? { milestoneId: query.milestoneId } : {}),
      ...(query.q ? { title: { contains: query.q } } : {}),
    },
    include: { checklist: true, milestone: { select: { title: true } } },
    take: 301,
  });
  const { items, hasMore } = withHasMore(rows, 300);
  const tasks = [...items].sort((a, b) => {
    const pa = PRIORITY_ORDER[a.priority] ?? 99;
    const pb = PRIORITY_ORDER[b.priority] ?? 99;
    if (pa !== pb) return pa - pb;
    const da = a.dueDate?.getTime() ?? Number.POSITIVE_INFINITY;
    const dbTime = b.dueDate?.getTime() ?? Number.POSITIVE_INFINITY;
    return da - dbTime;
  });
  return jsonOk({ tasks, hasMore });
});

export const POST = withApi({ auth: true }, async ({ req, user }) => {
  if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
  const body = taskCreateSchema.parse(await req.json());
  const project = await db.project.findFirst({
    where: { id: body.projectId, userId: user.id },
    select: { id: true },
  });
  if (!project) throw new ApiError(404, "PROJECT_NOT_FOUND", "پروژه یافت نشد.");
  if (body.milestoneId) {
    const milestone = await db.projectMilestone.findFirst({
      where: { id: body.milestoneId, projectId: body.projectId, userId: user.id },
      select: { id: true },
    });
    if (!milestone) throw new ApiError(404, "MILESTONE_NOT_FOUND", "نگاه‌بند یافت نشد.");
  }
  if (body.phaseId) {
    const phase = await db.projectPhase.findFirst({
      where: { id: body.phaseId, projectId: body.projectId, userId: user.id },
      select: { id: true },
    });
    if (!phase) throw new ApiError(404, "PHASE_NOT_FOUND", "فاز یافت نشد.");
  }
  const task = await db.task.create({
    data: {
      userId: user.id,
      projectId: body.projectId,
      milestoneId: body.milestoneId ?? null,
      phaseId: body.phaseId ?? null,
      title: body.title,
      description: body.description,
      priority: body.priority,
      estimatedMinutes: body.estimatedMinutes,
      startDate: body.startDate ? new Date(body.startDate) : null,
      dueDate: body.dueDate ? new Date(body.dueDate) : null,
      acceptanceCriteria: body.acceptanceCriteria,
    },
  });
  return jsonOk({ task });
});
