// POST /api/planner/reflection — save the end-of-day reflection for a date.

import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { clientIp } from "@/lib/api/origin";
import { reflectionSchema } from "@/lib/validation/schemas";
import { writeAudit } from "@/lib/audit";
import { setReflection } from "@/modules/execution/planner";

export const POST = withApi(
  { auth: true, rateLimit: { max: 60, windowMs: 60_000, key: "planner-reflection" } },
  async ({ req, user }) => {
  if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
  const body = reflectionSchema.parse(await req.json());
  const plan = await setReflection(user.id, body.reflection, body.date);
  await writeAudit({
    userId: user.id,
    action: "planner.reflection",
    entity: "DailyPlan",
    entityId: plan.id,
    meta: { date: plan.date },
    ip: clientIp(req),
  });
  return jsonOk({ plan });
});
