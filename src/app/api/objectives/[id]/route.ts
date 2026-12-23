// PATCH/DELETE /api/objectives/[id] — update or delete the user's own
// objective. Deleting cascades its key results; linked projects survive
// (SetNull) — direction metadata never deletes real work.

import { z } from "zod";
import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { clientIp } from "@/lib/api/origin";
import { deleteObjective, updateObjective } from "@/modules/direction/service";

const patchSchema = z.object({
  title: z.string().trim().min(1).max(120).optional(),
  status: z.enum(["ACTIVE", "ACHIEVED", "DROPPED"]).optional(),
  startDate: z.string().optional().nullable(),
  endDate: z.string().optional().nullable(),
});

export const PATCH = withApi(
  { auth: true, rateLimit: { max: 20, windowMs: 60_000, key: "direction:objective-patch", user: { max: 40, windowMs: 60_000 } } },
  async ({ req, params, user }) => {
    if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
    const { id } = params as { id: string };
    const patch = patchSchema.parse(await req.json());
    const objective = await updateObjective(user.id, id, patch, clientIp(req));
    return jsonOk({ objective });
  }
);

export const DELETE = withApi(
  { auth: true, rateLimit: { max: 10, windowMs: 60_000, key: "direction:objective-delete", user: { max: 20, windowMs: 60_000 } } },
  async ({ req, params, user }) => {
    if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
    const { id } = params as { id: string };
    const result = await deleteObjective(user.id, id, clientIp(req));
    return jsonOk(result);
  }
);
