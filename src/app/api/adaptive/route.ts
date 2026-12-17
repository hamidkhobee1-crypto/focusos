// GET /api/adaptive — the «Adaptive Execution & Learning» dashboard data
// (wave #82): the user's caps (from settings, honest defaults), real counts
// (attempts, outcomes, strategies tried/succeeded/failed), real time/cost
// sums, the top failure categories, the ESCALATED tasks with their decision
// reports (the engine stopped and waits for the user — never auto-cancels),
// and the ten most recent attempts. All numbers come from the real ledger;
// a zero is a real zero.

import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { adaptiveSummary } from "@/modules/execution/attempts";

export const GET = withApi(
  { auth: true, rateLimit: { max: 60, windowMs: 60_000, key: "adaptive" } },
  async ({ user }) => {
    if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
    const summary = await adaptiveSummary(user.id);
    return jsonOk(summary);
  }
);
