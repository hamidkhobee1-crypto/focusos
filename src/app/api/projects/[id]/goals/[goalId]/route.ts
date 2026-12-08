// PATCH/DELETE /api/projects/[id]/goals/[goalId] — update or delete a project goal.

import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { goalSchema } from "@/lib/validation/schemas";
import { db } from "@/lib/db";

export const PATCH = withApi<{ id: string; goalId: string }>(
  {rateLimit: { max: 60, windowMs: 60000, key: "projects-goals" },  auth: true },
  async ({ req, params, user }) => {
    if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
    const { id, goalId } = params;
    const body = goalSchema.partial().parse(await req.json());
    const goal = await db.projectGoal.findFirst({
      where: { id: goalId, projectId: id, userId: user.id },
    });
    if (!goal) throw new ApiError(404, "GOAL_NOT_FOUND", "هدف یافت نشد.");
    const updated = await db.projectGoal.update({
      where: { id: goalId },
      data: {
        ...(body.title !== undefined ? { title: body.title } : {}),
        ...(body.description !== undefined ? { description: body.description } : {}),
        ...(body.targetDate !== undefined
          ? { targetDate: body.targetDate ? new Date(body.targetDate) : null }
          : {}),
        ...(body.done !== undefined ? { done: body.done } : {}),
      },
    });
    return jsonOk({ goal: updated });
  }
);

export const DELETE = withApi<{ id: string; goalId: string }>(
  { auth: true, rateLimit: { max: 60, windowMs: 60_000, key: "projects-goals" } },
  async ({ params, user }) => {
  if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
  const { id, goalId } = params;
  const goal = await db.projectGoal.findFirst({
    where: { id: goalId, projectId: id, userId: user.id },
    select: { id: true },
  });
  if (!goal) throw new ApiError(404, "GOAL_NOT_FOUND", "هدف یافت نشد.");
  await db.projectGoal.delete({ where: { id: goalId } });
  return jsonOk({ deleted: true });
});
