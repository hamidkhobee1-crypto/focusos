// POST /api/agent/rearm — بازنشانی کلید قطع اضطراری (wave #69). The ONLY
// path back after the fuse is blown: clears the fuse and sets the requested
// mode in one write. The cleared reason is echoed back so the user sees
// exactly what interrupted the agent (three laws).

import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { clientIp } from "@/lib/api/origin";
import { agentModeSchema } from "@/lib/validation/schemas";
import { rearmAgent } from "@/modules/agent/service";

export const POST = withApi(
  { auth: true, rateLimit: { max: 10, windowMs: 60_000, key: "agent:rearm" } },
  async ({ req, user }) => {
    if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
    const body = agentModeSchema.parse(await req.json());
    const result = await rearmAgent(user.id, body.mode, clientIp(req));
    return jsonOk(result);
  }
);
