// POST /api/agent/actions/[id]/approve — the user approves ONE pending COPILOT
// action (reconciliation wave 0.27.1-E). The decision is a CAS flip
// (PENDING→EXECUTED in ONE conditional update): approving twice can never
// execute twice — the second call loses the race and gets the honest 409
// AGENT_STATE_CONCURRENT. On success the payload lands in TODAY's plan inside
// ONE transaction, items owned by the user (source USER), foreign taskIds
// dropped and reported. A foreign id is an honest 404 and the row is
// verifiably untouched.

import { z } from "zod";
import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { clientIp } from "@/lib/api/origin";
import { idString } from "@/lib/validation/schemas";
import { approveAgentAction } from "@/modules/agent/actions";

const paramsSchema = z.object({ id: idString });

export const POST = withApi(
  { auth: true, rateLimit: { max: 30, windowMs: 60_000, key: "agent-actions-approve" } },
  async ({ params, req, user }) => {
    if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
    const { id } = paramsSchema.parse(params);
    const result = await approveAgentAction(user.id, id, clientIp(req));
    return jsonOk(result);
  }
);
