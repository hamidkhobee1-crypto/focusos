// PATCH/DELETE /api/projects/[id]/phases/[phaseId] — update or delete a project phase.

import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { phaseSchema } from "@/lib/validation/schemas";
import { db } from "@/lib/db";

export const PATCH = withApi<{ id: string; phaseId: string }>(
  {rateLimit: { max: 60, windowMs: 60000, key: "projects-phases" },  auth: true },
  async ({ req, params, user }) => {
    if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
    const { id, phaseId } = params;
    const body = phaseSchema.partial().parse(await req.json());
    const phase = await db.projectPhase.findFirst({
      where: { id: phaseId, projectId: id, userId: user.id },
    });
    if (!phase) throw new ApiError(404, "PHASE_NOT_FOUND", "فاز یافت نشد.");
    const updated = await db.projectPhase.update({
      where: { id: phaseId },
      data: {
        ...(body.title !== undefined ? { title: body.title } : {}),
        ...(body.order !== undefined ? { order: body.order } : {}),
        ...(body.status !== undefined ? { status: body.status } : {}),
      },
    });
    return jsonOk({ phase: updated });
  }
);

export const DELETE = withApi<{ id: string; phaseId: string }>(
  { auth: true, rateLimit: { max: 60, windowMs: 60_000, key: "projects-phases" } },
  async ({ params, user }) => {
  if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
  const { id, phaseId } = params;
  const phase = await db.projectPhase.findFirst({
    where: { id: phaseId, projectId: id, userId: user.id },
    select: { id: true },
  });
  if (!phase) throw new ApiError(404, "PHASE_NOT_FOUND", "فاز یافت نشد.");
  await db.projectPhase.delete({ where: { id: phaseId } });
  return jsonOk({ deleted: true });
});
