// GET /api/visions — the user's WHOLE direction tree (Vision → Objective →
// KeyResult, with linked-project counts) in one bounded read; POST — create
// a vision. Owner-scoped by construction; the tree is the only read the
// direction page needs.

import { z } from "zod";
import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { clientIp } from "@/lib/api/origin";
import { createVision, listDirectionTree } from "@/modules/direction/service";

const createSchema = z.object({
  title: z.string().trim().min(1, "عنوان چشم‌انداز الزامی است").max(120),
  statement: z.string().trim().max(2000).optional(),
  horizonYear: z.number().int().min(1900).max(2100).optional(),
});

export const GET = withApi(
  { auth: true, rateLimit: { max: 120, windowMs: 60_000, key: "direction:list" } },
  async ({ user }) => {
    if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
    const visions = await listDirectionTree(user.id);
    return jsonOk({ visions });
  }
);

export const POST = withApi(
  {
    auth: true,
    rateLimit: { max: 10, windowMs: 60_000, key: "direction:vision-create", user: { max: 20, windowMs: 60_000 } },
  },
  async ({ req, user }) => {
    if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
    const body = createSchema.parse(await req.json());
    const vision = await createVision(user.id, body, clientIp(req));
    return jsonOk({ vision });
  }
);
