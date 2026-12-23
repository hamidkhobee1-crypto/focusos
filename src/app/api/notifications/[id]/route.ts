// PATCH/DELETE /api/notifications/[id] — read-state and removal for ONE of
// the user's own notifications. Owner-scoped: the WRITE itself always carries
// BOTH id and userId (hardening wave 0.27.0 — updateMany/deleteMany instead
// of a checked update), so a foreign id is simply not found (404), never
// modified, and a concurrent ownership change between check and write can
// never touch another user's row.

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
    const patched = await db.notification.updateMany({
      where: { id, userId: user.id },
      data: { readAt: new Date() },
    });
    if (patched.count === 0) {
      throw new ApiError(404, "NOTIFICATION_NOT_FOUND", "نوتیفیکیشن یافت نشد.");
    }
    const updated = await db.notification.findFirstOrThrow({ where: { id, userId: user.id } });
    return jsonOk({ notification: updated });
  }
);

export const DELETE = withApi(
  { auth: true, rateLimit: { max: 60, windowMs: 60_000, key: "notifications-delete" } },
  async ({ params, user }) => {
    if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
    const { id } = paramsSchema.parse(params);
    const deleted = await db.notification.deleteMany({ where: { id, userId: user.id } });
    if (deleted.count === 0) {
      throw new ApiError(404, "NOTIFICATION_NOT_FOUND", "نوتیفیکیشن یافت نشد.");
    }
    return jsonOk({ deleted: true });
  }
);
