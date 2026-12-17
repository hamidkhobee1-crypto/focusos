// GET /api/attempts — the user's attempt ledger with filters (task/project/
// outcome/open + page). Every record is the user's own (userId-scoped); the
// full history with all reasons is viewable (§7 acceptance #10).

import { z } from "zod";
import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { listAttempts } from "@/modules/execution/attempts";

const listSchema = z.object({
  taskId: z.string().min(1).optional(),
  projectId: z.string().min(1).optional(),
  outcome: z.enum(["SUCCEEDED", "PARTIAL", "UNRESOLVED", "FAILED"]).optional(),
  open: z.enum(["1", "true"]).optional(),
  page: z.coerce.number().int().min(1).optional(),
});

export const GET = withApi({ auth: true }, async ({ req, user }) => {
  if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
  const query = listSchema.parse(Object.fromEntries(req.nextUrl.searchParams));
  const ledger = await listAttempts(user.id, {
    taskId: query.taskId,
    projectId: query.projectId,
    outcome: query.outcome,
    open: query.open === "1" || query.open === "true",
    page: query.page,
  });
  return jsonOk(ledger);
});
