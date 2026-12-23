// POST /api/key-results — make an objective MEASURABLE: baseline → target
// with a unit. The parent objective must belong to the caller.

import { z } from "zod";
import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { clientIp } from "@/lib/api/origin";
import { createKeyResult } from "@/modules/direction/service";

const createSchema = z.object({
  objectiveId: z.string().min(1),
  title: z.string().trim().min(1, "عنوان نتیجهٔ کلیدی الزامی است").max(120),
  unit: z.string().trim().max(30).optional(),
  baselineValue: z.number().finite().optional(),
  targetValue: z.number().finite().optional(),
  dueDate: z.string().optional().nullable(),
});

export const POST = withApi(
  {
    auth: true,
    rateLimit: { max: 20, windowMs: 60_000, key: "direction:kr-create", user: { max: 40, windowMs: 60_000 } },
  },
  async ({ req, user }) => {
    if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
    const body = createSchema.parse(await req.json());
    const keyResult = await createKeyResult(user.id, body, clientIp(req));
    return jsonOk({ keyResult });
  }
);
