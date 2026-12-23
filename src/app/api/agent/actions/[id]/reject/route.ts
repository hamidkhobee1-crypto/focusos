// POST /api/agent/actions/[id]/reject — the user rejects ONE pending COPILOT
// action (reconciliation wave 0.27.1-E). CAS flip (PENDING→REJECTED), zero
// plan writes; a second reject is an honest 409, a foreign id an honest 404.

import { z } from "zod";
import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { clientIp } from "@/lib/api/origin";
import { idString } from "@/lib/validation/schemas";
import { rejectAgentAction } from "@/modules/agent/actions";

const paramsSchema = z.object({ id: idString });

export const POST = withApi(
  { auth: true, rateLimit: { max: 30, windowMs: 60_000, key: "agent-actions-reject" } },
  async ({ params, req, user }) => {
    if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
    const { id } = paramsSchema.parse(params);
    const result = await rejectAgentAction(user.id, id, clientIp(req));
    return jsonOk(result);
  }
);
