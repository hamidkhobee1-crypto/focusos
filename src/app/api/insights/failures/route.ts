// GET /api/insights/failures — Failure Intelligence, the cross-source failure
// report the adaptive dashboard never had: plan items planned-and-never-done
// across the past window, chronic avoided tasks, blocked/overdue work, agent
// suggestions rejected or rotting pending, failed strategy attempts with
// their dominant categories, and the two-half miss-rate trend. Every number
// comes from the user's OWN real ledgers (one-user scope, bounded reads,
// honest zeros), and every pattern carries its evidence + one actionable
// recommendation — a pattern that cannot be supported by data never fires.
//
// Optional query: ?windowDays=30 (clamped to 7..90; anything else — garbage,
// negative — falls back to the honest default of 30, never a guess).

import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { db } from "@/lib/db";
import { failureIntelligence } from "@/modules/execution/failure-intelligence";

export const GET = withApi(
  { auth: true, rateLimit: { max: 60, windowMs: 60_000, key: "insights-failures" } },
  async ({ req, user }) => {
    if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
    const settings = await db.userSettings.findUnique({ where: { userId: user.id } });
    const tz = settings?.timezone ?? "Asia/Tehran";
    const raw = req.nextUrl.searchParams.get("windowDays");
    const parsed = raw === null ? NaN : Number.parseInt(raw, 10);
    const windowDays = Number.isFinite(parsed) ? parsed : 30;
    const report = await failureIntelligence(user.id, tz, windowDays);
    return jsonOk(report);
  }
);
