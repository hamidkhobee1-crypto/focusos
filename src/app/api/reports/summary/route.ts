// GET /api/reports/summary — the independent execution/time/financial indicator report.

import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { buildReport } from "@/modules/reports/summary";

export const GET = withApi({ auth: true }, async ({ user }) => {
  if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
  const report = await buildReport(user.id);
  return jsonOk(report);
});
