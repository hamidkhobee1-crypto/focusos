// DELETE /api/customers/[id]/feedback/[feedbackId] — delete one owned
// feedback row of one owned customer, P1-W3 wave 0.32.0.
//
// The delete itself is user+customer+row scoped (deleteMany), so a lost race
// or a foreign id answers the same honest 404 and can never touch another
// user's log. Deleting is a real delete — the roadmap counts what exists,
// so removing a row honestly moves the collect-feedback step back.

import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { clientIp } from "@/lib/api/origin";
import { writeAudit } from "@/lib/audit";
import { db } from "@/lib/db";

export const DELETE = withApi<{ id: string; feedbackId: string }>(
  { auth: true, rateLimit: { max: 60, windowMs: 60_000, key: "customers" } },
  async ({ req, params, user }) => {
  if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
  const { id, feedbackId } = params;
  const deleted = await db.customerFeedback.deleteMany({
    where: { id: feedbackId, userId: user.id, customerId: id },
  });
  if (deleted.count === 0) {
    throw new ApiError(404, "FEEDBACK_NOT_FOUND", "بازخورد یافت نشد.");
  }
  await writeAudit({
    userId: user.id,
    action: "customer_feedback.deleted",
    entity: "CustomerFeedback",
    entityId: feedbackId,
    ip: clientIp(req),
  });
  return jsonOk({ deleted: true });
});
