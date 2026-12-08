// POST /api/tasks/[id]/complete — acceptance-gated completion with optional evidence note/url.

import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { clientIp } from "@/lib/api/origin";
import { taskCompleteSchema } from "@/lib/validation/schemas";
import { completeTask } from "@/modules/execution/tasks";

export const POST = withApi<{ id: string }>(
  { auth: true, rateLimit: { max: 60, windowMs: 60_000, key: "tasks-complete" } },
  async ({ req, params, user }) => {
  if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
  const { id } = params;
  const body = taskCompleteSchema.parse(await req.json());
  const result = await completeTask(
    user.id,
    id,
    { note: body.evidenceNote, url: body.evidenceUrl },
    clientIp(req)
  );
  return jsonOk({ task: result.task, evidenceCreated: result.evidenceCreated, alreadyDone: result.alreadyDone });
});
