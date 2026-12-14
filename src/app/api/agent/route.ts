// GET /api/agent — the agent console state: mode, kill-switch fuse,
// today's auto-action budget, and last heartbeat (wave #69).

import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { getAgentState } from "@/modules/agent/service";
import { dayStringInTz } from "@/lib/time";
import { db } from "@/lib/db";

export const GET = withApi({ auth: true }, async ({ user }) => {
  if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
  const settings = await db.userSettings.upsert({
    where: { userId: user.id },
    create: { userId: user.id },
    update: {},
  });
  const today = dayStringInTz(new Date(), settings.timezone);
  const { state } = await getAgentState(user.id, today);
  return jsonOk({ agent: state, timezone: settings.timezone });
});
