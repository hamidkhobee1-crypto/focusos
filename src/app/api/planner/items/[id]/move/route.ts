// POST /api/planner/items/[id]/move — move an unfinished item to tomorrow with a mandatory reason.

import { z } from "zod";
import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { moveItemToTomorrow } from "@/modules/execution/planner";

const bodySchema = z.object({ reason: z.string().trim().min(1).max(500) });

export const POST = withApi<{ id: string }>(
  { auth: true, rateLimit: { max: 60, windowMs: 60_000, key: "planner-items-move" } },
  async ({ req, params, user }) => {
  if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
  const { id } = params;
  const body = bodySchema.parse(await req.json());
  const item = await moveItemToTomorrow(user.id, id, body.reason);
  return jsonOk({ item });
});
