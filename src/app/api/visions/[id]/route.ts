// PATCH/DELETE /api/visions/[id] — update or delete the user's own vision.
// Ownership precheck: another user's vision id is an honest 404, never a leak.

import { z } from "zod";
import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { clientIp } from "@/lib/api/origin";
import { deleteVision, updateVision } from "@/modules/direction/service";

const patchSchema = z.object({
  title: z.string().trim().min(1).max(120).optional(),
  statement: z.string().trim().max(2000).optional(),
  horizonYear: z.number().int().min(1900).max(2100).optional(),
  active: z.boolean().optional(),
});

export const PATCH = withApi(
  { auth: true, rateLimit: { max: 20, windowMs: 60_000, key: "direction:vision-patch", user: { max: 40, windowMs: 60_000 } } },
  async ({ req, params, user }) => {
    if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
    const { id } = params as { id: string };
    const patch = patchSchema.parse(await req.json());
    const vision = await updateVision(user.id, id, patch, clientIp(req));
    return jsonOk({ vision });
  }
);

export const DELETE = withApi(
  { auth: true, rateLimit: { max: 10, windowMs: 60_000, key: "direction:vision-delete", user: { max: 20, windowMs: 60_000 } } },
  async ({ req, params, user }) => {
    if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
    const { id } = params as { id: string };
    const result = await deleteVision(user.id, id, clientIp(req));
    return jsonOk(result);
  }
);
