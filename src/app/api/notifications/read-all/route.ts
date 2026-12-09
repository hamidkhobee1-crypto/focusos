// POST /api/notifications/read-all — mark ALL of the user's notifications
// as read in one honest bulk update. Rate-limited (deliberate action) and
// audit-free by design: read state is presentation state, not a security
// event worth a log row.

import { db } from "@/lib/db";
import { ApiError, jsonOk, withApi } from "@/lib/api/response";

export const POST = withApi(
  { auth: true, rateLimit: { max: 20, windowMs: 60_000, key: "notifications-read-all" } },
  async ({ user }) => {
    if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
    const result = await db.notification.updateMany({
      where: { userId: user.id, readAt: null },
      data: { readAt: new Date() },
    });
    return jsonOk({ markedRead: result.count });
  }
);
