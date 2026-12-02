// GET /api/audit — the requesting user's own audit trail (Phase E).
// Strictly owner-scoped, newest first, honest page/hasMore paging. Read-only:
// audit rows are never editable or deletable through the API.

import { z } from "zod";
import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { listAuditEvents } from "@/lib/audit";

const querySchema = z.object({
  page: z.coerce.number().int().min(1).optional(),
  pageSize: z.coerce.number().int().min(1).max(100).optional(),
  // Optional prefix filter, e.g. "auth." shows only authentication events.
  action: z.string().trim().max(60).optional(),
});

export const GET = withApi({ auth: true }, async ({ req, user }) => {
  if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
  const query = querySchema.parse(Object.fromEntries(req.nextUrl.searchParams));
  const result = await listAuditEvents(user.id, query);
  return jsonOk(result);
});
