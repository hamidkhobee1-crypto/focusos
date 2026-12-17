// POST /api/tasks/[id]/adaptive-review — the explicit HUMAN answer to an
// escalation (wave #82). The engine stopped after the caps crossed; only
// this decision re-opens a window (CONTINUE_NEW_ROUND) or records the
// chosen path (RESCOPE / PAUSE_FOR_RESOURCES / CONCLUDE_MANUALLY). The
// decision NEVER mutates the task, the goal or the acceptance criteria —
// those change only through the real flows. A reason is mandatory (the
// decision journal stays honest); an honest snapshot of the escalation
// state is frozen into the record for the audit trail.

import { z } from "zod";
import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { clientIp } from "@/lib/api/origin";
import { decideReview } from "@/modules/execution/attempts";

const decideSchema = z.object({
  decision: z.enum(["CONTINUE_NEW_ROUND", "RESCOPE", "PAUSE_FOR_RESOURCES", "CONCLUDE_MANUALLY"]),
  reason: z.string().trim().min(10).max(2000),
});

export const POST = withApi<{ id: string }>(
  { auth: true, rateLimit: { max: 30, windowMs: 60_000, key: "adaptive" } },
  async ({ req, params, user }) => {
    if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
    const body = decideSchema.parse(await req.json());
    const decision = await decideReview(user.id, params.id, body, clientIp(req));
    return jsonOk({ decision });
  }
);
