// GET /api/focus — the current ACTIVE focus session (null when idle),
// plus real statistics and recent session history (additive fields —
// existing consumers reading `session` stay backward compatible).

import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { currentFocus, focusOverview } from "@/modules/execution/focus";

export const GET = withApi({ auth: true }, async ({ user }) => {
  if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
  const [session, overview] = await Promise.all([currentFocus(user.id), focusOverview(user.id)]);
  return jsonOk({ session, stats: overview.stats, recent: overview.recent });
});
