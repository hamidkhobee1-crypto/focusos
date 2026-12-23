// GET/POST /api/objectives — the user's objectives (with derived progress) or create one.
// Wave 0.27.0-B — the measurable top half of the Vision→Evidence chain.

import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { clientIp } from "@/lib/api/origin";
import { objectiveCreateSchema } from "@/lib/validation/schemas";
import { writeAudit } from "@/lib/audit";
import { createObjective, listObjectives } from "@/modules/objectives/service";

export const GET = withApi({ auth: true }, async ({ user }) => {
  if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
  const objectives = await listObjectives(user.id);
  return jsonOk({ objectives, hasMore: false });
});

export const POST = withApi(
  { auth: true, rateLimit: { max: 30, windowMs: 60_000, key: "objectives" } },
  async ({ req, user }) => {
    if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
    const body = objectiveCreateSchema.parse(await req.json());
    const objective = await createObjective(user.id, {
      title: body.title,
      description: body.description,
      horizon: body.horizon,
      dueDate: body.dueDate ?? null,
    });
    await writeAudit({
      userId: user.id,
      action: "objective.created",
      entity: "Objective",
      entityId: objective.id,
      ip: clientIp(req),
    });
    return jsonOk({ objective });
  }
);
