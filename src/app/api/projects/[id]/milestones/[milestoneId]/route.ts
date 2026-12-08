// PATCH/DELETE /api/projects/[id]/milestones/[milestoneId] — update (DONE stamps completedAt) or delete.

import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { milestoneSchema } from "@/lib/validation/schemas";
import { db } from "@/lib/db";

export const PATCH = withApi<{ id: string; milestoneId: string }>(
  {rateLimit: { max: 60, windowMs: 60000, key: "projects-milestones" },  auth: true },
  async ({ req, params, user }) => {
    if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
    const { id, milestoneId } = params;
    const body = milestoneSchema.partial().parse(await req.json());
    const milestone = await db.projectMilestone.findFirst({
      where: { id: milestoneId, projectId: id, userId: user.id },
    });
    if (!milestone) throw new ApiError(404, "MILESTONE_NOT_FOUND", "نگاه‌بند یافت نشد.");
    const updated = await db.projectMilestone.update({
      where: { id: milestoneId },
      data: {
        ...(body.title !== undefined ? { title: body.title } : {}),
        ...(body.description !== undefined ? { description: body.description } : {}),
        ...(body.dueDate !== undefined
          ? { dueDate: body.dueDate ? new Date(body.dueDate) : null }
          : {}),
        ...(body.status !== undefined
          ? { status: body.status, completedAt: body.status === "DONE" ? new Date() : null }
          : {}),
      },
    });
    return jsonOk({ milestone: updated });
  }
);

export const DELETE = withApi<{ id: string; milestoneId: string }>(
  {rateLimit: { max: 60, windowMs: 60000, key: "projects-milestones" },  auth: true },
  async ({ params, user }) => {
    if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
    const { id, milestoneId } = params;
    const milestone = await db.projectMilestone.findFirst({
      where: { id: milestoneId, projectId: id, userId: user.id },
      select: { id: true },
    });
    if (!milestone) throw new ApiError(404, "MILESTONE_NOT_FOUND", "نگاه‌بند یافت نشد.");
    await db.projectMilestone.delete({ where: { id: milestoneId } });
    return jsonOk({ deleted: true });
  }
);
