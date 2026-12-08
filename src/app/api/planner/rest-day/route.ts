// POST /api/planner/rest-day — toggle rest day for a date (clears pending items when enabled).

import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { clientIp } from "@/lib/api/origin";
import { restDaySchema } from "@/lib/validation/schemas";
import { writeAudit } from "@/lib/audit";
import { setRestDay } from "@/modules/execution/planner";

export const POST = withApi(
  { auth: true, rateLimit: { max: 60, windowMs: 60_000, key: "planner-rest-day" } },
  async ({ req, user }) => {
  if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
  const body = restDaySchema.parse(await req.json());
  const plan = await setRestDay(user.id, body.isRestDay, body.date);
  await writeAudit({
    userId: user.id,
    action: "planner.rest_day",
    entity: "DailyPlan",
    entityId: plan.id,
    meta: { date: plan.date, isRestDay: body.isRestDay },
    ip: clientIp(req),
  });
  return jsonOk({ plan });
});
