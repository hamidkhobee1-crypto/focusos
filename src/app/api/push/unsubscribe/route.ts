// POST /api/push/unsubscribe — remove one device's push subscription (wave #74).
//
// Owner-scoped strictly: the caller can only delete their OWN endpoint, and
// the answer honestly reports whether a row was actually deleted (false =
// nothing was registered for that endpoint — never a fake success).

import { z } from "zod";
import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { db } from "@/lib/db";

const unsubscribeSchema = z.object({
  endpoint: z.string().trim().min(10).max(2048),
});

export const POST = withApi(
  { auth: true, rateLimit: { max: 20, windowMs: 60_000, key: "push:unsubscribe" } },
  async ({ req, user }) => {
    if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
    const body = unsubscribeSchema.parse(await req.json());
    const deleted = await db.pushSubscription.deleteMany({
      where: { userId: user.id, endpoint: body.endpoint },
    });
    return jsonOk({ deleted: deleted.count > 0 });
  },
);
