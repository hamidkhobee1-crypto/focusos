// POST /api/agent/kill — کلید قطع اضطراری (emergency kill switch, wave #69).
// Blows the persistent fuse: mode → OFF instantly, the interrupted mode is
// frozen, the reason is recorded (owner-supplied or the honest default), and
// EVERY agent entry point refuses until an explicit re-arm. Survives reloads
// because it is plain DB state.

import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { clientIp } from "@/lib/api/origin";
import { agentKillSchema } from "@/lib/validation/schemas";
import { killAgent } from "@/modules/agent/service";

export const POST = withApi(
  { auth: true, rateLimit: { max: 10, windowMs: 60_000, key: "agent:kill" } },
  async ({ req, user }) => {
    if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
    const body = agentKillSchema.parse(await req.json().catch(() => ({})));
    const result = await killAgent(user.id, body?.reason ?? undefined, clientIp(req));
    return jsonOk(result);
  }
);
