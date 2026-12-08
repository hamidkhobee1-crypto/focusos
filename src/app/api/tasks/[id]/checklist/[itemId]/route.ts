// PATCH/DELETE /api/tasks/[id]/checklist/[itemId] — update (text/done) or delete a checklist item.

import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { checklistUpdateSchema } from "@/lib/validation/schemas";
import { db } from "@/lib/db";

export const PATCH = withApi<{ id: string; itemId: string }>(
  {rateLimit: { max: 60, windowMs: 60000, key: "tasks-checklist" },  auth: true },
  async ({ req, params, user }) => {
    if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
    const { id, itemId } = params;
    const body = checklistUpdateSchema.parse(await req.json());
    const item = await db.taskChecklist.findFirst({
      where: { id: itemId, taskId: id, userId: user.id },
    });
    if (!item) throw new ApiError(404, "CHECKLIST_ITEM_NOT_FOUND", "مورد چک‌لیست یافت نشد.");
    const updated = await db.taskChecklist.update({
      where: { id: itemId },
      data: {
        ...(body.done !== undefined ? { done: body.done } : {}),
        ...(body.text !== undefined ? { text: body.text } : {}),
      },
    });
    return jsonOk({ item: updated });
  }
);

export const DELETE = withApi<{ id: string; itemId: string }>(
  { auth: true, rateLimit: { max: 60, windowMs: 60_000, key: "tasks-checklist" } },
  async ({ params, user }) => {
  if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
  const { id, itemId } = params;
  const item = await db.taskChecklist.findFirst({
    where: { id: itemId, taskId: id, userId: user.id },
    select: { id: true },
  });
  if (!item) throw new ApiError(404, "CHECKLIST_ITEM_NOT_FOUND", "مورد چک‌لیست یافت نشد.");
  await db.taskChecklist.delete({ where: { id: itemId } });
  return jsonOk({ deleted: true });
});
