// POST /api/planner/items — add a manual item to a day plan.

import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { planItemCreateSchema } from "@/lib/validation/schemas";
import { addManualItem } from "@/modules/execution/planner";

export const POST = withApi(
  { auth: true, rateLimit: { max: 60, windowMs: 60_000, key: "planner-items" } },
  async ({ req, user }) => {
  if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
  const body = planItemCreateSchema.parse(await req.json());
  const item = await addManualItem(user.id, body);
  return jsonOk({ item });
});
