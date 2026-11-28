// GET /api/planner/today — the day plan (with items) for ?date= or today in the user timezone.

import { z } from "zod";
import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { dayString } from "@/lib/validation/schemas";
import { getPlanForDay } from "@/modules/execution/planner";

const querySchema = z.object({ date: dayString.optional() });

export const GET = withApi({ auth: true }, async ({ req, user }) => {
  if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
  const query = querySchema.parse(Object.fromEntries(req.nextUrl.searchParams));
  const plan = await getPlanForDay(user.id, query.date);
  return jsonOk(plan);
});
