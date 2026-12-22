// GET/PATCH/DELETE /api/objectives/[id] — one owned objective: detail with
// derived progress, update, delete (KeyResults cascade; Task/Evidence links
// dissolve to null via the FK).

import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { clientIp } from "@/lib/api/origin";
import { objectiveUpdateSchema } from "@/lib/validation/schemas";
import { writeAudit } from "@/lib/audit";
import { deleteObjective, getObjective, updateObjective } from "@/modules/objectives/service";

export const GET = withApi<{ id: string }>({ auth: true }, async ({ params, user }) => {
  if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
  const { id } = params;
  const objective = await getObjective(user.id, id);
  return jsonOk({ objective });
});

export const PATCH = withApi<{ id: string }>(
  { auth: true, rateLimit: { max: 30, windowMs: 60_000, key: "objectives" } },
  async ({ req, params, user }) => {
    if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
    const { id } = params;
    const body = objectiveUpdateSchema.parse(await req.json());
    const objective = await updateObjective(user.id, id, {
      ...(body.title !== undefined ? { title: body.title } : {}),
      ...(body.description !== undefined ? { description: body.description } : {}),
      ...(body.horizon !== undefined ? { horizon: body.horizon } : {}),
      ...(body.status !== undefined ? { status: body.status } : {}),
      ...(body.dueDate !== undefined ? { dueDate: body.dueDate ?? null } : {}),
    });
    await writeAudit({
      userId: user.id,
      action: "objective.updated",
      entity: "Objective",
      entityId: id,
      meta: { fields: Object.keys(body) },
      ip: clientIp(req),
    });
    return jsonOk({ objective });
  }
);

export const DELETE = withApi<{ id: string }>(
  { auth: true, rateLimit: { max: 30, windowMs: 60_000, key: "objectives" } },
  async ({ req, params, user }) => {
    if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
    const { id } = params;
    await deleteObjective(user.id, id);
    await writeAudit({
      userId: user.id,
      action: "objective.deleted",
      entity: "Objective",
      entityId: id,
      ip: clientIp(req),
    });
    return jsonOk({ deleted: true });
  }
);
