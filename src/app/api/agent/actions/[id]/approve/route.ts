// POST /api/agent/actions/[id]/approve — the human answer to a COPILOT
// proposal (hardening wave). Execution is the CAS-gated path in
// modules/agent/actions.ts: only a still-PENDING row transitions, so a
// double-click can never execute twice; the plan-item inserts are idempotent
// by the (planId, taskId) unique index. The day is recomputed server-side in
// the user's own timezone — a client-supplied date is never trusted.

import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { clientIp } from "@/lib/api/origin";
import { db } from "@/lib/db";
import { executeAgentAction, todayInTz } from "@/modules/agent/actions";

export const POST = withApi(
  {
    auth: true,
    rateLimit: {
      max: 20,
      windowMs: 60_000,
      key: "agent:actions:approve",
      user: { max: 40, windowMs: 60_000 },
    },
  },
  async ({ req, params, user }) => {
    if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
    const { id } = params as { id: string };
    const settings = await db.userSettings.findUnique({
      where: { userId: user.id },
      select: { timezone: true, dailyCapacityMinutes: true },
    });
    const tz = settings?.timezone || "Asia/Tehran";
    const capacity = settings?.dailyCapacityMinutes ?? 180;
    const result = await executeAgentAction(user.id, id, {
      today: todayInTz(tz),
      capacityMinutes: capacity,
      ip: clientIp(req),
      via: "approve",
    });
    return jsonOk(result);
  }
);
