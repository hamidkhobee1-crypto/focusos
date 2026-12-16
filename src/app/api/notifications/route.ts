// GET /api/notifications — the signed-in user's notifications, newest first.
//
// Owner-scoped strictly (like audit): one user never sees another user's
// rows. `filter=unread` for the badge view; the answer always carries the
// honest `unreadCount` (a real count query) and hasMore paging, so the bell
// UI can render «N خوانده‌نشده» without inventing anything.

import { z } from "zod";
import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { withHasMore, pageQuery, pagedParams, pagedResult } from "@/lib/api/pagination";
import { db } from "@/lib/db";
import { syncDeadlineReminders, syncStalePauseReminders } from "@/modules/notifications/reminders";

const listQuerySchema = z.object({
  filter: z.enum(["all", "unread"]).optional(),
  ...pageQuery,
});

export const GET = withApi({ auth: true }, async ({ req, user }) => {
  if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
  const query = listQuerySchema.parse(Object.fromEntries(req.nextUrl.searchParams));
  const paging = pagedParams(query);
  const where = { userId: user.id, ...(query.filter === "unread" ? { readAt: null } : {}) };

  // Deadline reminders (decision #43): listing is also the sync trigger.
  // Best-effort by contract — it never throws and never duplicates.
  await syncDeadlineReminders(user.id);
  // Wave #80 — stale-pause nudges ride the same bell sync (bounded, own
  // cap, own dedupe): opening the bell also refreshes the «تعیین تکلیف»
  // nudges without waiting for the 2h heartbeat.
  await syncStalePauseReminders(user.id);

  const [rows, unreadCount] = await Promise.all([
    (async () => {
      if (paging) {
        return db.notification.findMany({
          where,
          orderBy: { createdAt: "desc" },
          skip: paging.skip,
          take: paging.take,
        });
      }
      // Unpaged callers get a bounded window (latest 50) — the bell UI only
      // needs the newest slice, and the honest hasMore flag is preserved.
      return db.notification.findMany({
        where,
        orderBy: { createdAt: "desc" },
        take: 51,
      });
    })(),
    db.notification.count({ where: { userId: user.id, readAt: null } }),
  ]);

  if (paging) {
    const { items, hasMore, page, pageSize } = pagedResult(rows, paging);
    return jsonOk({ notifications: items, unreadCount, hasMore, page, pageSize });
  }
  const { items, hasMore } = withHasMore(rows, 50);
  return jsonOk({ notifications: items, unreadCount, hasMore });
});
