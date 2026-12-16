// GET /api/notifications/sweep/last — «آخرین یادآور زمان‌بندی‌شده» (wave #78).
//
// The shaped, privacy-safe read side of the wave-#76 scheduled reminder
// sweep. The sweep's own audit row is SYSTEM-level (userId null), so the
// general user-scoped audit reader can never show it; this route exposes
// ONLY the newest sweep summary, with failures reduced to the requesting
// user's own entries plus an honest count for everyone else. Same
// system-telemetry precedent as GET /api/ai/status; read-only.

import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { loadLastReminderSweep } from "@/modules/notifications/sweep-last";

export const dynamic = "force-dynamic";

export const GET = withApi(
  { auth: true, rateLimit: { key: "notifications:sweep-last", max: 30, windowMs: 60_000 } },
  async ({ user }) => {
    if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
    return jsonOk(await loadLastReminderSweep(user.id));
  }
);
