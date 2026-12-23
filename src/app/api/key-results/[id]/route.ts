// PATCH/DELETE /api/key-results/[id] — update or delete a key result. The
// currentValue update is THE audited progress write (the previous value
// travels in the audit row so progress history stays honest).

import { z } from "zod";
import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { clientIp } from "@/lib/api/origin";
import { deleteKeyResult, updateKeyResult } from "@/modules/direction/service";

const patchSchema = z.object({
  title: z.string().trim().min(1).max(120).optional(),
  unit: z.string().trim().max(30).optional(),
  baselineValue: z.number().finite().optional(),
  targetValue: z.number().finite().optional(),
  currentValue: z.number().finite().optional(),
  dueDate: z.string().optional().nullable(),
  status: z.enum(["OPEN", "ACHIEVED", "MISSED"]).optional(),
});

export const PATCH = withApi(
  { auth: true, rateLimit: { max: 30, windowMs: 60_000, key: "direction:kr-patch", user: { max: 60, windowMs: 60_000 } } },
  async ({ req, params, user }) => {
    if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
    const { id } = params as { id: string };
    const patch = patchSchema.parse(await req.json());
    const keyResult = await updateKeyResult(user.id, id, patch, clientIp(req));
    return jsonOk({ keyResult });
  }
);

export const DELETE = withApi(
  { auth: true, rateLimit: { max: 10, windowMs: 60_000, key: "direction:kr-delete", user: { max: 20, windowMs: 60_000 } } },
  async ({ req, params, user }) => {
    if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
    const { id } = params as { id: string };
    const result = await deleteKeyResult(user.id, id, clientIp(req));
    return jsonOk(result);
  }
);
