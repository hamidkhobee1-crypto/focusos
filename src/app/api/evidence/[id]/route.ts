// DELETE /api/evidence/[id] — delete an owned evidence record.

import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { clientIp } from "@/lib/api/origin";
import { writeAudit } from "@/lib/audit";
import { db } from "@/lib/db";

export const DELETE = withApi<{ id: string }>(
  { auth: true, rateLimit: { max: 60, windowMs: 60_000, key: "evidence" } },
  async ({ req, params, user }) => {
  if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
  const { id } = params;
  const evidence = await db.evidence.findFirst({ where: { id, userId: user.id }, select: { id: true } });
  if (!evidence) throw new ApiError(404, "EVIDENCE_NOT_FOUND", "شواهد یافت نشد.");
  await db.evidence.delete({ where: { id } });
  await writeAudit({
    userId: user.id,
    action: "evidence.deleted",
    entity: "Evidence",
    entityId: id,
    ip: clientIp(req),
  });
  return jsonOk({ deleted: true });
});
