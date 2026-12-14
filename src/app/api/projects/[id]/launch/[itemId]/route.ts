// PATCH/DELETE /api/projects/[id]/launch/[itemId] — update or delete one
// post-launch item (wave #65). PATCH stays partial; the kind/stance pair is
// re-validated on the merged result so an invalid combination can never land.

import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { clientIp } from "@/lib/api/origin";
import { launchItemUpdateSchema } from "@/lib/validation/schemas";
import { deleteLaunchItem, updateLaunchItem } from "@/modules/projects/launch";

export const PATCH = withApi<{ id: string; itemId: string }>(
  { auth: true, rateLimit: { max: 60, windowMs: 60_000, key: "projects-launch" } },
  async ({ req, params, user }) => {
    if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
    const { id, itemId } = params;
    const body = launchItemUpdateSchema.parse(await req.json());
    const item = await updateLaunchItem(user.id, id, itemId, body, clientIp(req));
    return jsonOk({ item });
  }
);

export const DELETE = withApi<{ id: string; itemId: string }>(
  { auth: true, rateLimit: { max: 60, windowMs: 60_000, key: "projects-launch" } },
  async ({ req, params, user }) => {
    if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
    const { id, itemId } = params;
    await deleteLaunchItem(user.id, id, itemId, clientIp(req));
    return jsonOk({ deleted: true });
  }
);
