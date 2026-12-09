// GET /api/focus — the current ACTIVE focus session (null when idle),
// plus real statistics and recent session history (additive fields —
// existing consumers reading `session` stay backward compatible).
//
// Decision #40 — optional `page` query: when present, a paginated FULL
// history (`history`) is returned alongside the overview so the focus page
// can page through every session, not just the last 8.

import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { currentFocus, focusHistory, focusOverview } from "@/modules/execution/focus";

export const GET = withApi({ auth: true }, async ({ req, user }) => {
  if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
  const pageParam = req.nextUrl.searchParams.get("page");
  const [session, overview] = await Promise.all([currentFocus(user.id), focusOverview(user.id)]);
  const history =
    pageParam !== null
      ? await focusHistory(user.id, Number(pageParam) || 1)
      : null;
  return jsonOk({ session, stats: overview.stats, recent: overview.recent, history });
});
