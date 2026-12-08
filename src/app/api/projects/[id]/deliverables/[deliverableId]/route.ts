// PATCH/DELETE /api/projects/[id]/deliverables/[deliverableId] — update or delete a deliverable.

import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { deliverableSchema } from "@/lib/validation/schemas";
import { db } from "@/lib/db";

export const PATCH = withApi<{ id: string; deliverableId: string }>(
  {rateLimit: { max: 60, windowMs: 60000, key: "projects-deliverables" },  auth: true },
  async ({ req, params, user }) => {
    if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
    const { id, deliverableId } = params;
    const body = deliverableSchema.partial().parse(await req.json());
    const deliverable = await db.deliverable.findFirst({
      where: { id: deliverableId, projectId: id, userId: user.id },
    });
    if (!deliverable) throw new ApiError(404, "DELIVERABLE_NOT_FOUND", "مورد تحویلی یافت نشد.");
    if (body.taskId) {
      const task = await db.task.findFirst({
        where: { id: body.taskId, projectId: id, userId: user.id },
        select: { id: true },
      });
      if (!task) throw new ApiError(404, "TASK_NOT_FOUND", "وظیفه یافت نشد.");
    }
    const updated = await db.deliverable.update({
      where: { id: deliverableId },
      data: {
        ...(body.title !== undefined ? { title: body.title } : {}),
        ...(body.description !== undefined ? { description: body.description } : {}),
        ...(body.taskId !== undefined ? { taskId: body.taskId } : {}),
        ...(body.status !== undefined ? { status: body.status } : {}),
      },
    });
    return jsonOk({ deliverable: updated });
  }
);

export const DELETE = withApi<{ id: string; deliverableId: string }>(
  {rateLimit: { max: 60, windowMs: 60000, key: "projects-deliverables" },  auth: true },
  async ({ params, user }) => {
    if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
    const { id, deliverableId } = params;
    const deliverable = await db.deliverable.findFirst({
      where: { id: deliverableId, projectId: id, userId: user.id },
      select: { id: true },
    });
    if (!deliverable) throw new ApiError(404, "DELIVERABLE_NOT_FOUND", "مورد تحویلی یافت نشد.");
    await db.deliverable.delete({ where: { id: deliverableId } });
    return jsonOk({ deleted: true });
  }
);
