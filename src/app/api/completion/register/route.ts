// GET /api/completion/register — the Completion Guardian's register (P2
// wave 0.34.0). One derived answer to "what is genuinely unfinished right
// now?" — read from the user's real rows across the three chains:
// MONEY (unsettled promises aging past the grace window), EXECUTION
// (stalled experiments, past-due milestones/tasks, escalations waiting for
// a human decision), MARKET (cold leads, unpaid active customers, ACTED
// opportunities stuck at L1/L2 on the real verification ladder).
//
// Honesty contract: nothing is stored, nothing mutates, nothing is decided
// by a machine. An empty register is a real result (everything that exists
// is closed), never a placeholder. The register is the same derivation the
// specialized pages show — verification and adaptiveSummary are REUSED, not
// re-implemented here.

import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { getCompletionRegister } from "@/modules/completion/register";

export const GET = withApi(
  { auth: true, rateLimit: { max: 60, windowMs: 60_000, key: "completion-register" } },
  async ({ user }) => {
    if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای دیدن دفتر ناتمام‌ها باید وارد سیستم شوید.");
    const register = await getCompletionRegister(user.id);
    return jsonOk(register);
  },
);
