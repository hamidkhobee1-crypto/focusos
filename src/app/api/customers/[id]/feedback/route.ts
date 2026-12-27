// GET/POST /api/customers/[id]/feedback — the structured post-sale feedback
// loop, P1-W3 wave 0.32.0 (the item the 0.31.0 boundaries honestly deferred).
//
// Honest by construction: a feedback row is ONE conversation the user
// recorded — what the customer actually said (summary, required) and what
// the offer will change because of it (changeProposal, optional). Nothing is
// inferred or AI-generated; an empty summary is a 400, not a stored
// placeholder. The First Customer Roadmap counts these rows in the
// collect-feedback step, but the «improve the offer» step still demands
// objective repetition/retention signals — recording a proposal never claims
// an improved offer. Rows are records, not drafts: no PATCH — a wrong entry
// is deleted and re-recorded, so the log stays an append/delete history.

import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { withHasMore } from "@/lib/api/pagination";
import { clientIp } from "@/lib/api/origin";
import { customerFeedbackCreateSchema } from "@/lib/validation/schemas";
import { writeAudit } from "@/lib/audit";
import { db } from "@/lib/db";

/** Shared guard: the customer must exist and belong to the caller. */
async function ownedCustomerOr404(customerId: string, userId: string) {
  const customer = await db.customer.findFirst({
    where: { id: customerId, userId },
    select: { id: true, displayName: true },
  });
  if (!customer) throw new ApiError(404, "CUSTOMER_NOT_FOUND", "مشتری یافت نشد.");
  return customer;
}

export const GET = withApi<{ id: string }>(
  { auth: true, rateLimit: { max: 60, windowMs: 60_000, key: "customers" } },
  async ({ params, user }) => {
  if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
  const { id } = params;
  await ownedCustomerOr404(id, user.id);

  const rows = await db.customerFeedback.findMany({
    where: { userId: user.id, customerId: id },
    orderBy: { createdAt: "desc" },
    take: 101,
  });
  const { items: feedbacks, hasMore } = withHasMore(rows, 100);
  return jsonOk({ feedbacks, hasMore });
});

export const POST = withApi<{ id: string }>(
  { auth: true, rateLimit: { max: 60, windowMs: 60_000, key: "customers" } },
  async ({ req, params, user }) => {
  if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
  const { id } = params;
  const customer = await ownedCustomerOr404(id, user.id);
  const body = customerFeedbackCreateSchema.parse(await req.json());

  const feedback = await db.customerFeedback.create({
    data: {
      userId: user.id,
      customerId: id,
      summary: body.summary,
      changeProposal: body.changeProposal,
      occurredAt: body.occurredAt ? new Date(body.occurredAt) : null,
    },
  });
  await writeAudit({
    userId: user.id,
    action: "customer_feedback.created",
    entity: "CustomerFeedback",
    entityId: feedback.id,
    ip: clientIp(req),
  });
  return jsonOk({ feedback, customer: { id: customer.id, displayName: customer.displayName } });
});
