// GET/POST /api/finance — list transactions (filters) + strict separation
// summary, or record a new transaction.
//
// Money rules (master prompt §14): received revenue only from COMPLETED
// transactions; net profit = received − actual expenses. Potentials and
// pending receivables are reported separately and never merged.

import { z } from "zod";
import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { withHasMore, pageQuery, pagedParams, pagedResult } from "@/lib/api/pagination";
import { clientIp } from "@/lib/api/origin";
import { financeTxCreateSchema, financeTxKind, idString } from "@/lib/validation/schemas";
import { summarizeFinance } from "@/modules/finance/calc";
import { writeAudit } from "@/lib/audit";
import { db } from "@/lib/db";

const listQuerySchema = z.object({
  projectId: idString.optional(),
  opportunityId: idString.optional(),
  customerId: idString.optional(),
  type: z.enum(["INCOME", "EXPENSE"]).optional(),
  status: z.enum(["PENDING", "COMPLETED"]).optional(),
  kind: financeTxKind.optional(),
  ...pageQuery,
});

export const GET = withApi({ auth: true }, async ({ req, user }) => {
  if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
  const query = listQuerySchema.parse(Object.fromEntries(req.nextUrl.searchParams));

  const where = {
    userId: user.id,
    ...(query.projectId ? { projectId: query.projectId } : {}),
    ...(query.opportunityId ? { opportunityId: query.opportunityId } : {}),
    ...(query.customerId ? { customerId: query.customerId } : {}),
    ...(query.type ? { type: query.type } : {}),
    ...(query.status ? { status: query.status } : {}),
    ...(query.kind ? { kind: query.kind } : {}),
  };

  // Summary is computed over ALL matching transactions, not the first page.
  const all = await db.financialTransaction.findMany({
    where,
    select: { type: true, status: true, kind: true, amount: true },
  });
  const summary = summarizeFinance(
    all.map((t) => ({
      type: t.type as "INCOME" | "EXPENSE",
      status: t.status as "PENDING" | "COMPLETED",
      kind: t.kind as Parameters<typeof summarizeFinance>[0][number]["kind"],
      amount: t.amount,
    }))
  );
  const paging = pagedParams(query);
  const txRows = await db.financialTransaction.findMany({
    where,
    orderBy: { occurredAt: "desc" },
    skip: paging?.skip,
    take: paging ? paging.take : 201,
  });
  if (paging) {
    const { items: transactions, page, pageSize, hasMore } = pagedResult(txRows, paging);
    return jsonOk({ transactions, summary, hasMore, page, pageSize });
  }
  const { items: transactions, hasMore } = withHasMore(txRows, 200);

  return jsonOk({ transactions, summary, hasMore });
});

export const POST = withApi(
  { auth: true, rateLimit: { max: 60, windowMs: 60_000, key: "finance" } },
  async ({ req, user }) => {
  if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
  const body = financeTxCreateSchema.parse(await req.json());
  const ip = clientIp(req);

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

  const transaction = await db.financialTransaction.create({
    data: {
      userId: user.id,
      projectId: body.projectId ?? null,
      evidenceId: body.evidenceId ?? null,
      customerId: body.customerId ?? null,
      opportunityId: body.opportunityId ?? null,
      revenueModel: body.revenueModel,
      acquisitionChannel: body.acquisitionChannel,
      type: body.type,
      status: body.status,
      kind: body.kind,
      amount: body.amount,
      category: body.category,
      description: body.description,
      occurredAt: new Date(body.occurredAt),
    },
  });
  await writeAudit({
    userId: user.id,
    action: "finance.created",
    entity: "FinancialTransaction",
    entityId: transaction.id,
    ip,
  });
  return jsonOk({ transaction });
});
