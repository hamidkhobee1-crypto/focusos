// POST /api/objectives/[id]/key-results — add a measurable key result to an owned objective.

import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { clientIp } from "@/lib/api/origin";
import { keyResultCreateSchema } from "@/lib/validation/schemas";
import { writeAudit } from "@/lib/audit";
import { createKeyResult } from "@/modules/objectives/service";

export const POST = withApi<{ id: string }>(
  { auth: true, rateLimit: { max: 60, windowMs: 60_000, key: "key-results" } },
  async ({ req, params, user }) => {
    if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
    const { id } = params;
    const body = keyResultCreateSchema.parse(await req.json());
    const keyResult = await createKeyResult(user.id, id, {
      title: body.title,
      unit: body.unit,
      direction: body.direction,
      startValue: body.startValue,
      targetValue: body.targetValue,
      currentValue: body.currentValue,
      dueDate: body.dueDate ?? null,
    });
    await writeAudit({
      userId: user.id,
      action: "key_result.created",
      entity: "KeyResult",
      entityId: keyResult.id,
      meta: { objectiveId: id },
      ip: clientIp(req),
    });
    return jsonOk({ keyResult });
  }
);
