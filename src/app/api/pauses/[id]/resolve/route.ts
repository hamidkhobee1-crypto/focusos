// POST /api/pauses/[id]/resolve — decide the fate of a paused task
// (wave #80): RESUMED (task back to IN_PROGRESS), RESCHEDULED (task back to
// TODO with an optional fresh dueDate) or CANCELLED (task cancelled with
// the ledger's reason kept). The ledger narrates; the engine's own rules
// (acceptance criteria, checklist) are never bypassed — a task is completed
// only through the real completion flow, which auto-resolves its records.

import { z } from "zod";
import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { clientIp } from "@/lib/api/origin";
import { resolvePause } from "@/modules/execution/pauses";

const resolveSchema = z.object({
  resolution: z.enum(["RESUMED", "RESCHEDULED", "CANCELLED"]),
  dueDate: z.string().optional().nullable(),
});

export const POST = withApi<{ id: string }>(
  { auth: true, rateLimit: { max: 30, windowMs: 60_000, key: "pauses" } },
  async ({ req, params, user }) => {
    if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
    const body = resolveSchema.parse(await req.json());
    const record = await resolvePause(user.id, params.id, body, clientIp(req));
    return jsonOk({ record });
  }
);
