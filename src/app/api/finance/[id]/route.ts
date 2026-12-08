// PATCH/DELETE /api/finance/[id] — update or delete an owned transaction.

import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { clientIp } from "@/lib/api/origin";
import { financeTxUpdateSchema } from "@/lib/validation/schemas";
import { writeAudit } from "@/lib/audit";
import { db } from "@/lib/db";

async function requireOwned(userId: string, id: string) {
  const tx = await db.financialTransaction.findFirst({
    where: { id, userId },
    select: { id: true },
  });
  if (!tx) throw new ApiError(404, "TRANSACTION_NOT_FOUND", "تراکنش یافت نشد.");
  return tx;
}

export const PATCH = withApi<{ id: string }>(
  { auth: true, rateLimit: { max: 60, windowMs: 60_000, key: "finance" } },
  async ({ req, params, user }) => {
  if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
  const { id } = params;
  await requireOwned(user.id, id);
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

  const transaction = await db.financialTransaction.update({
    where: { id },
    data: {
      ...(body.projectId !== undefined ? { projectId: body.projectId ?? null } : {}),
      ...(body.evidenceId !== undefined ? { evidenceId: body.evidenceId ?? null } : {}),
      ...(body.type !== undefined ? { type: body.type } : {}),
      ...(body.status !== undefined ? { status: body.status } : {}),
      ...(body.kind !== undefined ? { kind: body.kind } : {}),
      ...(body.amount !== undefined ? { amount: body.amount } : {}),
      ...(body.category !== undefined ? { category: body.category } : {}),
      ...(body.description !== undefined ? { description: body.description } : {}),
      ...(body.occurredAt !== undefined ? { occurredAt: new Date(body.occurredAt) } : {}),
    },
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
  await requireOwned(user.id, id);
  await db.financialTransaction.delete({ where: { id } });
  await writeAudit({
    userId: user.id,
    action: "finance.deleted",
    entity: "FinancialTransaction",
    entityId: id,
    ip: clientIp(req),
  });
  return jsonOk({ deleted: true });
});
