// GET/POST /api/tasks/[id]/checklist — list items or append one at the end (order = current count).

import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { checklistSchema } from "@/lib/validation/schemas";
import { db } from "@/lib/db";

async function requireOwnedTask(userId: string, taskId: string): Promise<void> {
  const task = await db.task.findFirst({ where: { id: taskId, userId }, select: { id: true } });
  if (!task) throw new ApiError(404, "TASK_NOT_FOUND", "وظیفه یافت نشد.");
}

export const GET = withApi<{ id: string }>({ auth: true }, async ({ params, user }) => {
  if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
  const { id } = params;
  await requireOwnedTask(user.id, id);
  const items = await db.taskChecklist.findMany({
    where: { taskId: id },
    orderBy: [{ order: "asc" }, { createdAt: "asc" }],
  });
  return jsonOk({ items });
});

export const POST = withApi<{ id: string }>(
  { auth: true, rateLimit: { max: 60, windowMs: 60_000, key: "tasks-checklist" } },
  async ({ req, params, user }) => {
  if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
  const { id } = params;
  const body = checklistSchema.parse(await req.json());
  await requireOwnedTask(user.id, id);
  const count = await db.taskChecklist.count({ where: { taskId: id } });
  const item = await db.taskChecklist.create({
    data: { taskId: id, userId: user.id, text: body.text, order: count },
  });
  return jsonOk({ item });
});
