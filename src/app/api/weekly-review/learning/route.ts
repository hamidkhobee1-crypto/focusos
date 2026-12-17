// GET /api/weekly-review/learning — the wave-#83 learning section for the
// weekly review. One honest, advisory read of the REAL StrategyAttempt /
// AdaptiveReviewDecision ledger for one Iranian week (Saturday-start,
// ?weekStart=YYYY-MM-DD or the current week): what was tried, what actually
// happened, which human decisions were recorded, and which escalations are
// still OPEN. Nothing here mutates anything; every zero is a real zero.

import { z } from "zod";
import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { dayString } from "@/lib/validation/schemas";
import { weeklyLearning } from "@/modules/execution/attempts";

const querySchema = z.object({ weekStart: dayString.optional() });

export const GET = withApi({ auth: true }, async ({ req, user }) => {
  if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
  const query = querySchema.parse(Object.fromEntries(req.nextUrl.searchParams));
  const report = await weeklyLearning(user.id, query.weekStart);
  return jsonOk(report);
});
