// POST /api/projects/[id]/research — set the project as the single RESEARCH track.

import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { startResearch } from "@/modules/projects/gatekeeper";

export const POST = withApi<{ id: string }>({ auth: true }, async ({ params, user }) => {
  if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
  const { id } = params;
  await startResearch(user.id, id);
  return jsonOk({ started: true });
});
