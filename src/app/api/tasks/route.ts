// GET/POST /api/tasks — filter/sort tasks (priority weight, dueDate) or create one in an owned project.

import { z } from "zod";
import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { withHasMore, pageQuery, pagedParams } from "@/lib/api/pagination";
import { idString, taskCreateSchema, taskPriority, taskStatus } from "@/lib/validation/schemas";
import { requireOwnedKeyResult } from "@/modules/objectives/service";
import { db } from "@/lib/db";

const listQuerySchema = z.object({
  projectId: idString.optional(),
  status: taskStatus.optional(),
  priority: taskPriority.optional(),
  milestoneId: idString.optional(),
  q: z.string().trim().max(200).optional(),
  ...pageQuery,
});

const PRIORITY_ORDER: Record<string, number> = { CRITICAL: 0, HIGH: 1, MEDIUM: 2, LOW: 3 };

export const GET = withApi({ auth: true }, async ({ req, user }) => {
  if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
  const query = listQuerySchema.parse(Object.fromEntries(req.nextUrl.searchParams));
  const where = {
    userId: user.id,
    ...(query.projectId ? { projectId: query.projectId } : {}),
    ...(query.status ? { status: query.status } : {}),
    ...(query.priority ? { priority: query.priority } : {}),
    ...(query.milestoneId ? { milestoneId: query.milestoneId } : {}),
    ...(query.q ? { title: { contains: query.q } } : {}),
  };
  const paging = pagedParams(query);
  // Paged mode fetches the user's full matching set (no take cap): the list is
  // priority-weighted in JS, so a SQL skip/take slice would interleave
  // non-deterministic row order into pages. Single-user data volume keeps this
  // honest and cheap; total is returned so the pager can show real bounds.
  const rows = await db.task.findMany({
    where,
    include: { checklist: true, milestone: { select: { title: true } } },
    ...(paging ? {} : { take: 301 }),
  });
  const sortTasks = (list: typeof rows) =>
    [...list].sort((a, b) => {
      const pa = PRIORITY_ORDER[a.priority] ?? 99;
      const pb = PRIORITY_ORDER[b.priority] ?? 99;
      if (pa !== pb) return pa - pb;
      const da = a.dueDate?.getTime() ?? Number.POSITIVE_INFINITY;
      const dbTime = b.dueDate?.getTime() ?? Number.POSITIVE_INFINITY;
      return da - dbTime;
    });
  if (paging) {
    const sorted = sortTasks(rows);
    const items = sorted.slice(paging.skip, paging.skip + paging.pageSize);
    const hasMore = paging.skip + items.length < sorted.length;
    return jsonOk({
      tasks: items,
      hasMore,
      page: paging.page,
      pageSize: paging.pageSize,
      total: sorted.length,
    });
  }
  const { items, hasMore } = withHasMore(rows, 300);
  const tasks = sortTasks(items);
  return jsonOk({ tasks, hasMore });
});

export const POST = withApi(
  { auth: true, rateLimit: { max: 60, windowMs: 60_000, key: "tasks" } },
  async ({ req, user }) => {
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
  // Wave 0.27.0-B — a task may serve a Key Result, but only the user's OWN.
  if (body.keyResultId) {
    await requireOwnedKeyResult(user.id, body.keyResultId);
  }
  const task = await db.task.create({
    data: {
      userId: user.id,
      projectId: body.projectId,
      milestoneId: body.milestoneId ?? null,
      phaseId: body.phaseId ?? null,
      keyResultId: body.keyResultId ?? null,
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
