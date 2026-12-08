// GET /api/ideas/duplicates — proactive duplicate scan across the backlog.
//
// Returns the top similar title pairs among the user's own BACKLOG ideas
// (≤200 most recent, pure CPU scoring). Read-only helper for the
// «دوگانه‌یاب» UI: users find duplicates before they pile up, and every pair
// can flow straight into the preview + merge flow.

import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { findDuplicatePairs } from "@/modules/ideas/service";

export const GET = withApi(
  { auth: true, rateLimit: { max: 10, windowMs: 60_000, key: "ideas-duplicates" } },
  async ({ user }) => {
    if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
    const pairs = await findDuplicatePairs(user.id);
    return jsonOk(pairs);
  }
);
