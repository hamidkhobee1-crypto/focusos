// POST /api/agent/mode — switch the agent mode (OFF | ADVISOR | COPILOT |
// PILOT). Refuses with 409 AGENT_KILLED while the emergency kill-switch fuse
// is blown (wave #69); re-arm is the only path back.

import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { clientIp } from "@/lib/api/origin";
import { agentModeSchema } from "@/lib/validation/schemas";
import { setAgentMode } from "@/modules/agent/service";

export const POST = withApi(
  { auth: true, rateLimit: { max: 20, windowMs: 60_000, key: "agent:mode" } },
  async ({ req, user }) => {
    if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
    const body = agentModeSchema.parse(await req.json());
    const result = await setAgentMode(user.id, body.mode, clientIp(req));
    return jsonOk(result);
  }
);
