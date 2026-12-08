// PATCH/DELETE /api/planner/items/[id] — update a plan item (done/minutes/reason) or delete it.

import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { plannerItemUpdateSchema } from "@/lib/validation/schemas";
import { updatePlanItem } from "@/modules/execution/planner";
import { db } from "@/lib/db";

export const PATCH = withApi<{ id: string }>(
  { auth: true, rateLimit: { max: 60, windowMs: 60_000, key: "planner-items" } },
  async ({ req, params, user }) => {
  if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
  const { id } = params;
  const body = plannerItemUpdateSchema.parse(await req.json());
  const item = await updatePlanItem(user.id, id, body);
  return jsonOk({ item });
});

export const DELETE = withApi<{ id: string }>(
  { auth: true, rateLimit: { max: 60, windowMs: 60_000, key: "planner-items" } },
  async ({ params, user }) => {
  if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
  const { id } = params;
  const item = await db.dailyPlanItem.findFirst({
    where: { id, plan: { userId: user.id } },
    select: { id: true },
  });
  if (!item) throw new ApiError(404, "ITEM_NOT_FOUND", "مورد برنامه یافت نشد.");
  await db.dailyPlanItem.delete({ where: { id } });
  return jsonOk({ deleted: true });
});
