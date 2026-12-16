// GET/POST /api/pauses — the pause ledger (wave #80, «دفتر توقف‌ها»).
// POST pauses an open task with a MANDATORY structured reason (the backend
// enforcement the product review demanded — the task goes BLOCKED in the
// same transaction). GET lists the ledger: OPEN first, honest durations on
// resolved rows, null on open ones (never a guess).

import { z } from "zod";
import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { clientIp } from "@/lib/api/origin";
import { createTaskPause, listPauses } from "@/modules/execution/pauses";

const createSchema = z.object({
  taskId: z.string().min(1),
  category: z.enum(["PERSONAL", "TECHNICAL", "RESOURCE_MISSING", "NEW_PRIORITY", "ENERGY", "OTHER"]),
  reason: z.string().trim().min(1).max(2000),
  nextAction: z.string().trim().min(1).max(2000),
});

export const POST = withApi(
  { auth: true, rateLimit: { max: 30, windowMs: 60_000, key: "pauses" } },
  async ({ req, user }) => {
    if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
    const body = createSchema.parse(await req.json());
    const record = await createTaskPause(user.id, body.taskId, body, clientIp(req));
    return jsonOk({ record });
  }
);

const listSchema = z.object({
  status: z.enum(["OPEN", "RESOLVED"]).optional(),
  category: z.string().optional(),
  page: z.coerce.number().int().min(1).optional(),
});

export const GET = withApi({ auth: true }, async ({ req, user }) => {
  if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
  const query = listSchema.parse(Object.fromEntries(req.nextUrl.searchParams));
  const ledger = await listPauses(user.id, query);
  return jsonOk(ledger);
});
