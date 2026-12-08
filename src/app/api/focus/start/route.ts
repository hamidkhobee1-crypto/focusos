// POST /api/focus/start — start (or resume) a focus session for a task.
// Returns the FocusSessionDto shape (taskTitle + live elapsedSeconds) so the
// timer survives page refreshes without recomputing from raw rows.

import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { focusStartSchema } from "@/lib/validation/schemas";
import { startFocus } from "@/modules/execution/focus";

function toSessionDto(session: {
  id: string;
  taskId: string;
  plannedMinutes: number;
  startedAt: Date;
  task: { id: string; title: string };
}) {
  return {
    id: session.id,
    taskId: session.taskId,
    taskTitle: session.task.title,
    plannedMinutes: session.plannedMinutes,
    startedAt: session.startedAt.toISOString(),
    elapsedSeconds: Math.max(
      0,
      Math.floor((Date.now() - session.startedAt.getTime()) / 1000)
    ),
  };
}

export const POST = withApi(
  { auth: true, rateLimit: { max: 60, windowMs: 60_000, key: "focus-start" } },
  async ({ req, user }) => {
  if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
  const body = focusStartSchema.parse(await req.json());
  const result = await startFocus(user.id, body.taskId, body.plannedMinutes);
  const raw = result.session as unknown as {
    id: string;
    taskId: string;
    plannedMinutes: number;
    startedAt: Date;
    task: { id: string; title: string };
  };
  return jsonOk({ session: toSessionDto(raw), resumed: result.resumed });
});
