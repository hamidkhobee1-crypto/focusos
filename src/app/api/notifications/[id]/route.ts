// PATCH/DELETE /api/notifications/[id] — read-state and removal for ONE of
// the user's own notifications. Owner-scoped: the where clause always carries
// BOTH id and userId, so a foreign id is simply not found (404), never
// modified.

import { z } from "zod";
import { db } from "@/lib/db";
import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { idString } from "@/lib/validation/schemas";

const paramsSchema = z.object({ id: idString });

export const PATCH = withApi(
  { auth: true, rateLimit: { max: 60, windowMs: 60_000, key: "notifications-read-one" } },
  async ({ params, user }) => {
    if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
    const { id } = paramsSchema.parse(params);
    const existing = await db.notification.findFirst({
      where: { id, userId: user.id },
      select: { id: true },
    });
    if (!existing) {
      throw new ApiError(404, "NOTIFICATION_NOT_FOUND", "نوتیفیکیشن یافت نشد.");
    }
    const updated = await db.notification.update({
      where: { id },
      data: { readAt: new Date() },
    });
    return jsonOk({ notification: updated });
  }
);

export const DELETE = withApi(
  { auth: true, rateLimit: { max: 60, windowMs: 60_000, key: "notifications-delete" } },
  async ({ params, user }) => {
    if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
    const { id } = paramsSchema.parse(params);
    const existing = await db.notification.findFirst({
      where: { id, userId: user.id },
      select: { id: true },
    });
    if (!existing) {
      throw new ApiError(404, "NOTIFICATION_NOT_FOUND", "نوتیفیکیشن یافت نشد.");
    }
    await db.notification.delete({ where: { id } });
    return jsonOk({ deleted: true });
  }
);
