// POST /api/agent/actions/[id]/reject — the honest "no" (hardening wave).
// CAS transition PENDING → REJECTED, audited; a rejected proposal never
// executes and never revives.

import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { clientIp } from "@/lib/api/origin";
import { rejectAgentAction } from "@/modules/agent/actions";

export const POST = withApi(
  {
    auth: true,
    rateLimit: { max: 20, windowMs: 60_000, key: "agent:actions:reject" },
  },
  async ({ req, params, user }) => {
    if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
    const { id } = params as { id: string };
    const result = await rejectAgentAction(user.id, id, { ip: clientIp(req) });
    return jsonOk(result);
  }
);
