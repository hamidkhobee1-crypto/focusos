// POST /api/projects/[id]/complete — «پایان ساخت و ورود به فاز پس از انتشار»
// (wave #65). The ONLY code path that ever sets status="COMPLETED": the
// mandatory reason is journaled as Decision(kind EXIT) and audited. By
// gatekeeper design, COMPLETED releases the single primary slot.

import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { clientIp } from "@/lib/api/origin";
import { projectCompleteSchema } from "@/lib/validation/schemas";
import { completeProject } from "@/modules/projects/gatekeeper";

export const POST = withApi<{ id: string }>(
  { auth: true, rateLimit: { max: 60, windowMs: 60_000, key: "projects-complete" } },
  async ({ req, params, user }) => {
    if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
    const { id } = params;
    const body = projectCompleteSchema.parse(await req.json());
    const result = await completeProject(user.id, id, body.reason, clientIp(req));
    return jsonOk({ project: result.project });
  }
);
