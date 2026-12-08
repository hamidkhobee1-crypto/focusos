// POST /api/projects/[id]/activate — activate the MAIN project via Gatekeeper (optional switch confirmation).

import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { clientIp } from "@/lib/api/origin";
import { projectActivateSchema } from "@/lib/validation/schemas";
import { activateProject } from "@/modules/projects/gatekeeper";

export const POST = withApi<{ id: string }>(
  { auth: true, rateLimit: { max: 60, windowMs: 60_000, key: "projects-activate" } },
  async ({ req, params, user }) => {
  if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
  const { id } = params;
  const body = projectActivateSchema.parse(await req.json());
  const result = await activateProject(user.id, id, body.confirmSwitch, clientIp(req));
  return jsonOk({
    project: result.project,
    pausedProject: result.pausedProject,
    switched: Boolean(result.pausedProject),
  });
});
