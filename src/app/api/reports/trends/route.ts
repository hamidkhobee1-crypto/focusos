// GET /api/reports/trends — chart series for the professional report/dashboard
// charts (decision #40): 14-day focus minutes, 8-week completed income/expense,
// 6-week task completion and the idea-score distribution. Same honest
// definitions as /api/reports/summary — zeros are real zeros, never fake data.

import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { buildTrends } from "@/modules/reports/trends";

export const GET = withApi({ auth: true }, async ({ user }) => {
  if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
  const trends = await buildTrends(user.id);
  return jsonOk(trends);
});
