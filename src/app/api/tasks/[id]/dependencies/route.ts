// GET/POST/DELETE /api/tasks/[id]/dependencies — manage blocking edges (self/cycle/duplicate guarded).

import { z } from "zod";
import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { idString, taskDependencySchema } from "@/lib/validation/schemas";
import { db } from "@/lib/db";

const deleteQuerySchema = z.object({ dependsOnTaskId: idString });
const MAX_CHAIN_DEPTH = 50;

async function requireOwnedTask(userId: string, taskId: string): Promise<void> {
  const task = await db.task.findFirst({ where: { id: taskId, userId }, select: { id: true } });
  if (!task) throw new ApiError(404, "TASK_NOT_FOUND", "وظیفه یافت نشد.");
}

export const GET = withApi<{ id: string }>({ auth: true }, async ({ params, user }) => {
  if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
  const { id } = params;
  await requireOwnedTask(user.id, id);
  const dependencies = await db.taskDependency.findMany({
    where: { taskId: id },
    include: { dependsOn: { select: { id: true, title: true, status: true } } },
    orderBy: { createdAt: "asc" },
  });
  return jsonOk({ dependencies });
});

export const POST = withApi<{ id: string }>(
  { auth: true, rateLimit: { max: 60, windowMs: 60_000, key: "tasks-dependencies" } },
  async ({ req, params, user }) => {
  if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
  const { id } = params;
  const body = taskDependencySchema.parse(await req.json());
  await requireOwnedTask(user.id, id);
  if (body.dependsOnTaskId === id) {
    throw new ApiError(400, "SELF_DEPENDENCY", "یک وظیفه نمی‌تواند به خودش وابسته باشد.");
  }
  const dependsOn = await db.task.findFirst({
    where: { id: body.dependsOnTaskId, userId: user.id },
    select: { id: true },
  });
  if (!dependsOn) throw new ApiError(404, "TASK_NOT_FOUND", "وظیفه یافت نشد.");
  let current: string = body.dependsOnTaskId;
  for (let depth = 0; depth < MAX_CHAIN_DEPTH; depth++) {
    if (current === id) throw new ApiError(400, "DEPENDENCY_CYCLE", "این وابستگی یک حلقه می‌سازد.");
    const edge = await db.taskDependency.findFirst({
      where: { taskId: current },
      select: { dependsOnTaskId: true },
    });
    if (!edge) break;
    current = edge.dependsOnTaskId;
  }
  const existing = await db.taskDependency.findFirst({
    where: { taskId: id, dependsOnTaskId: body.dependsOnTaskId },
    select: { id: true },
  });
  if (existing) throw new ApiError(409, "DEPENDENCY_EXISTS", "این وابستگی قبلاً ثبت شده است.");
  const dependency = await db.taskDependency.create({
    data: { taskId: id, dependsOnTaskId: body.dependsOnTaskId },
  });
  return jsonOk({ dependency });
});

export const DELETE = withApi<{ id: string }>(
  { auth: true, rateLimit: { max: 60, windowMs: 60_000, key: "tasks-dependencies" } },
  async ({ req, params, user }) => {
  if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
  const { id } = params;
  const query = deleteQuerySchema.parse(Object.fromEntries(req.nextUrl.searchParams));
  await requireOwnedTask(user.id, id);
  const deleted = await db.taskDependency.deleteMany({
    where: { taskId: id, dependsOnTaskId: query.dependsOnTaskId },
  });
  if (deleted.count === 0) throw new ApiError(404, "DEPENDENCY_NOT_FOUND", "وابستگی یافت نشد.");
  return jsonOk({ deleted: true });
});
