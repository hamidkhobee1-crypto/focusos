// POST /api/objectives — decompose a vision into a bounded objective.
// The parent vision must belong to the caller (ownership validated here).

import { z } from "zod";
import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { clientIp } from "@/lib/api/origin";
import { createObjective } from "@/modules/direction/service";

const createSchema = z.object({
  visionId: z.string().min(1),
  title: z.string().trim().min(1, "عنوان هدف الزامی است").max(120),
  startDate: z.string().optional().nullable(),
  endDate: z.string().optional().nullable(),
});

export const POST = withApi(
  {
    auth: true,
    rateLimit: { max: 20, windowMs: 60_000, key: "direction:objective-create", user: { max: 40, windowMs: 60_000 } },
  },
  async ({ req, user }) => {
    if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
    const body = createSchema.parse(await req.json());
    const objective = await createObjective(user.id, body, clientIp(req));
    return jsonOk({ objective });
  }
);
