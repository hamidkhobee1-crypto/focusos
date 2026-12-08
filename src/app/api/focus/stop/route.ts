// POST /api/focus/stop — end the active session, write a time entry, recalc task minutes.

import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { focusStopSchema } from "@/lib/validation/schemas";
import { stopFocus } from "@/modules/execution/focus";

export const POST = withApi(
  { auth: true, rateLimit: { max: 60, windowMs: 60_000, key: "focus-stop" } },
  async ({ req, user }) => {
  if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
  const body = focusStopSchema.parse(await req.json());
  const result = await stopFocus(user.id, { result: body.result, notes: body.notes });
  return jsonOk({ minutes: result.minutes, timeEntry: result.timeEntry, session: result.session });
});
