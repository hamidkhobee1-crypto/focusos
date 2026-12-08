// GET/POST /api/time-entries — list entries (taskId/from/to filters) or add a manual entry.

import { z } from "zod";
import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { withHasMore, pageQuery, pagedParams, pagedResult } from "@/lib/api/pagination";
import { clientIp } from "@/lib/api/origin";
import { idString, timeEntryCreateSchema } from "@/lib/validation/schemas";
import { writeAudit } from "@/lib/audit";
import { recalcForUser } from "@/modules/execution/tasks";
import { db } from "@/lib/db";

const listQuerySchema = z.object({
  taskId: idString.optional(),
  from: z
    .string()
    .refine((v) => !Number.isNaN(Date.parse(v)), "تاریخ نامعتبر است")
    .optional(),
  to: z
    .string()
    .refine((v) => !Number.isNaN(Date.parse(v)), "تاریخ نامعتبر است")
    .optional(),
  ...pageQuery,
});

export const GET = withApi({ auth: true }, async ({ req, user }) => {
  if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
  const query = listQuerySchema.parse(Object.fromEntries(req.nextUrl.searchParams));
  const startedAt: { gte?: Date; lte?: Date } = {
    ...(query.from ? { gte: new Date(query.from) } : {}),
    ...(query.to ? { lte: new Date(query.to) } : {}),
  };
  const paging = pagedParams(query);
  const rows = await db.timeEntry.findMany({
    where: {
      userId: user.id,
      ...(query.taskId ? { taskId: query.taskId } : {}),
      ...(Object.keys(startedAt).length > 0 ? { startedAt } : {}),
    },
    orderBy: { startedAt: "desc" },
    skip: paging?.skip,
    take: paging ? paging.take : 101,
  });
  if (paging) {
    const { items: entries, page, pageSize, hasMore } = pagedResult(rows, paging);
    return jsonOk({ entries, hasMore, page, pageSize });
  }
  const { items: entries, hasMore } = withHasMore(rows, 100);
  return jsonOk({ entries, hasMore });
});

export const POST = withApi(
  { auth: true, rateLimit: { max: 60, windowMs: 60_000, key: "time-entries" } },
  async ({ req, user }) => {
  if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
  const body = timeEntryCreateSchema.parse(await req.json());
  const ip = clientIp(req);
  const task = await db.task.findFirst({
    where: { id: body.taskId, userId: user.id },
    select: { id: true, projectId: true },
  });
  if (!task) throw new ApiError(404, "TASK_NOT_FOUND", "وظیفه یافت نشد.");
  const entry = await db.timeEntry.create({
    data: {
      userId: user.id,
      taskId: task.id,
      projectId: task.projectId,
      minutes: body.minutes,
      startedAt: body.startedAt ? new Date(body.startedAt) : new Date(),
      source: "MANUAL",
      note: body.note,
    },
  });
  await recalcForUser(user.id, task.id);
  await writeAudit({
    userId: user.id,
    action: "time_entry.created",
    entity: "TimeEntry",
    entityId: entry.id,
    meta: { taskId: task.id, minutes: entry.minutes },
    ip,
  });
  return jsonOk({ entry });
});
