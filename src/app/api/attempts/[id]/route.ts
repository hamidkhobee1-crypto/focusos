// GET /api/attempts/[id] — one attempt's full detail (ownership-scoped).

import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { db } from "@/lib/db";
import { toAttemptDto } from "@/modules/execution/attempts";

export const GET = withApi<{ id: string }>(
  { auth: true, rateLimit: { max: 60, windowMs: 60_000, key: "adaptive" } },
  async ({ params, user }) => {
    if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
    const row = await db.strategyAttempt.findFirst({
      where: { id: params.id, userId: user.id },
      include: { task: { select: { title: true } } },
    });
    if (!row) throw new ApiError(404, "ATTEMPT_NOT_FOUND", "تلاش یافت نشد.");
    return jsonOk({ attempt: toAttemptDto(row) });
  }
);
