// PATCH/DELETE /api/finance/[id] — update or delete an owned transaction.
//
// Hardening wave 0.27.0: the write itself is now user-scoped —
// updateMany/deleteMany always carry BOTH id and userId, so even a check-
// then-act window (ownership verified on one read, row deleted or re-owned
// by a concurrent request before the write) can never touch another user's
// row. A lost race answers the same honest 404 as a foreign id always did.

import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { clientIp } from "@/lib/api/origin";
import { financeTxUpdateSchema } from "@/lib/validation/schemas";
import { writeAudit } from "@/lib/audit";
import { db } from "@/lib/db";

export const PATCH = withApi<{ id: string }>(
  { auth: true, rateLimit: { max: 60, windowMs: 60_000, key: "finance" } },
  async ({ req, params, user }) => {
  if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
  const { id } = params;
  const body = financeTxUpdateSchema.parse(await req.json());

  if (body.projectId) {
    const project = await db.project.findFirst({
      where: { id: body.projectId, userId: user.id },
      select: { id: true },
    });
    if (!project) throw new ApiError(404, "PROJECT_NOT_FOUND", "پروژه یافت نشد.");
  }
  if (body.evidenceId) {
    const evidence = await db.evidence.findFirst({
      where: { id: body.evidenceId, userId: user.id },
      select: { id: true },
    });
    if (!evidence) throw new ApiError(404, "EVIDENCE_NOT_FOUND", "شواهد یافت نشد.");
  }
  if (body.customerId) {
    const customer = await db.customer.findFirst({
      where: { id: body.customerId, userId: user.id },
      select: { id: true },
    });
    if (!customer) throw new ApiError(404, "CUSTOMER_NOT_FOUND", "مشتری یافت نشد.");
  }
  if (body.opportunityId) {
    const opportunity = await db.opportunity.findFirst({
      where: { id: body.opportunityId, userId: user.id },
      select: { id: true },
    });
    if (!opportunity) throw new ApiError(404, "OPPORTUNITY_NOT_FOUND", "فرصت یافت نشد.");
  }

  const patched = await db.financialTransaction.updateMany({
    where: { id, userId: user.id },
    data: {
      ...(body.projectId !== undefined ? { projectId: body.projectId ?? null } : {}),
      ...(body.evidenceId !== undefined ? { evidenceId: body.evidenceId ?? null } : {}),
      ...(body.customerId !== undefined ? { customerId: body.customerId ?? null } : {}),
      ...(body.opportunityId !== undefined ? { opportunityId: body.opportunityId ?? null } : {}),
      ...(body.revenueModel !== undefined ? { revenueModel: body.revenueModel } : {}),
      ...(body.acquisitionChannel !== undefined ? { acquisitionChannel: body.acquisitionChannel } : {}),
      ...(body.type !== undefined ? { type: body.type } : {}),
      ...(body.status !== undefined ? { status: body.status } : {}),
      ...(body.kind !== undefined ? { kind: body.kind } : {}),
      ...(body.amount !== undefined ? { amount: body.amount } : {}),
      ...(body.category !== undefined ? { category: body.category } : {}),
      ...(body.description !== undefined ? { description: body.description } : {}),
      ...(body.occurredAt !== undefined ? { occurredAt: new Date(body.occurredAt) } : {}),
    },
  });
  if (patched.count === 0) {
    throw new ApiError(404, "TRANSACTION_NOT_FOUND", "تراکنش یافت نشد.");
  }
  const transaction = await db.financialTransaction.findFirstOrThrow({
    where: { id, userId: user.id },
  });
  await writeAudit({
    userId: user.id,
    action: "finance.updated",
    entity: "FinancialTransaction",
    entityId: id,
    ip: clientIp(req),
  });
  return jsonOk({ transaction });
});

export const DELETE = withApi<{ id: string }>(
  { auth: true, rateLimit: { max: 60, windowMs: 60_000, key: "finance" } },
  async ({ req, params, user }) => {
  if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
  const { id } = params;
  const deleted = await db.financialTransaction.deleteMany({ where: { id, userId: user.id } });
  if (deleted.count === 0) {
    throw new ApiError(404, "TRANSACTION_NOT_FOUND", "تراکنش یافت نشد.");
  }
  await writeAudit({
    userId: user.id,
    action: "finance.deleted",
    entity: "FinancialTransaction",
    entityId: id,
    ip: clientIp(req),
  });
  return jsonOk({ deleted: true });
});
