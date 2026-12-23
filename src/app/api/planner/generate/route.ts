// POST /api/planner/generate — generate system suggestions for a day (optionally replacing pending items).

import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { clientIp } from "@/lib/api/origin";
import { plannerGenerateSchema } from "@/lib/validation/schemas";
import { generatePlan } from "@/modules/execution/planner";

export const POST = withApi(
  { auth: true, rateLimit: { max: 10, windowMs: 60_000, key: "planner-generate", user: { max: 30, windowMs: 60_000 } } },
  async ({ req, user }) => {
  if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
  const body = plannerGenerateSchema.parse(await req.json());
  const result = await generatePlan(user.id, body, clientIp(req));
  return jsonOk({ plan: result.plan, restDay: result.restDay, suggestions: result.suggestions });
});
