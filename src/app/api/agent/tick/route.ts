// POST /api/agent/tick — one agent heartbeat (wave #69). Poll-driven: the
// client ticks on page open and every 60 s while the agent is active; the
// engine itself refuses to act when killed, at OFF, during quiet hours, or
// past the daily auto-action cap. Read-only modes never mutate anything.

import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { clientIp } from "@/lib/api/origin";
import { agentTick } from "@/modules/agent/engine";
import { dayStringInTz } from "@/lib/time";
import { db } from "@/lib/db";

export const POST = withApi(
  { auth: true, rateLimit: { max: 30, windowMs: 300_000, key: "agent:tick", user: { max: 120, windowMs: 300_000 } } },
  async ({ req, user }) => {
    if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
    const settings = await db.userSettings.upsert({
      where: { userId: user.id },
      create: { userId: user.id },
      update: {},
    });
    // Wave #83 — the row is ALREADY here; passing it removes the engine's
    // duplicated sequential settings roundtrip from the 60-second heartbeat.
    const result = await agentTick(user.id, {
      tz: settings.timezone,
      ip: clientIp(req),
      settings,
    });
    return jsonOk({ result });
  }
);
