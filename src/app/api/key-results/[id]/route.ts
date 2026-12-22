// PATCH/DELETE /api/key-results/[id] — update one owned key result (its real
// currentValue is the progress input) or remove it (Task/Evidence links
// dissolve to null; the rows themselves survive).

import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { clientIp } from "@/lib/api/origin";
import { keyResultUpdateSchema } from "@/lib/validation/schemas";
import { writeAudit } from "@/lib/audit";
import { deleteKeyResult, updateKeyResult } from "@/modules/objectives/service";

export const PATCH = withApi<{ id: string }>(
  { auth: true, rateLimit: { max: 60, windowMs: 60_000, key: "key-results" } },
  async ({ req, params, user }) => {
    if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
    const { id } = params;
    const body = keyResultUpdateSchema.parse(await req.json());
    const keyResult = await updateKeyResult(user.id, id, {
      ...(body.title !== undefined ? { title: body.title } : {}),
      ...(body.unit !== undefined ? { unit: body.unit } : {}),
      ...(body.direction !== undefined ? { direction: body.direction } : {}),
      ...(body.startValue !== undefined ? { startValue: body.startValue } : {}),
      ...(body.targetValue !== undefined ? { targetValue: body.targetValue } : {}),
      ...(body.currentValue !== undefined ? { currentValue: body.currentValue } : {}),
      ...(body.status !== undefined ? { status: body.status } : {}),
      ...(body.dueDate !== undefined ? { dueDate: body.dueDate ?? null } : {}),
    });
    await writeAudit({
      userId: user.id,
      action: "key_result.updated",
      entity: "KeyResult",
      entityId: id,
      meta: { fields: Object.keys(body) },
      ip: clientIp(req),
    });
    return jsonOk({ keyResult });
  }
);

export const DELETE = withApi<{ id: string }>(
  { auth: true, rateLimit: { max: 60, windowMs: 60_000, key: "key-results" } },
  async ({ req, params, user }) => {
    if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
    const { id } = params;
    await deleteKeyResult(user.id, id);
    await writeAudit({
      userId: user.id,
      action: "key_result.deleted",
      entity: "KeyResult",
      entityId: id,
      ip: clientIp(req),
    });
    return jsonOk({ deleted: true });
  }
);
