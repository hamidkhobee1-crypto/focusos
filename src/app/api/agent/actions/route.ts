// GET /api/agent/actions — the user's own agent approval queue (reconciliation
// wave 0.27.1-E). Status-filterable, honestly paged, and the pending count
// travels separately so the UI badge can never drift from the real rows.

import { z } from "zod";
import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { pageQuery, pagedParams } from "@/lib/api/pagination";
import { listAgentActions } from "@/modules/agent/actions";

const listQuerySchema = z.object({
  status: z.enum(["PENDING", "EXECUTED", "REJECTED"]).optional(),
  ...pageQuery,
});

export const GET = withApi(
  { auth: true, rateLimit: { max: 60, windowMs: 60_000, key: "agent-actions-list" } },
  async ({ req, user }) => {
    if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
    const query = listQuerySchema.parse(Object.fromEntries(req.nextUrl.searchParams));
    const paging = pagedParams(query);
    const result = await listAgentActions(user.id, {
      status: query.status,
      page: paging?.page,
      pageSize: paging?.pageSize,
    });
    return jsonOk(result);
  }
);
