// GET/POST /api/customers — list customers (filters) or record a new one.
//
// P1 wave 0.30.0 — the first-customer ledger. Honest by construction:
// every descriptive field is optional free text the user enters; conversion
// is NEVER stored — it is derived from attributed completed INCOME
// transactions, so no stored flag can drift from the ledger. This route is
// the CRUD surface; the derived metrics (time to first customer, repeat
// revenue, ARPC) are computed from the finance ledger, never from this table.

import { z } from "zod";
import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { withHasMore, pageQuery, pagedParams, pagedResult } from "@/lib/api/pagination";
import { clientIp } from "@/lib/api/origin";
import { customerCreateSchema, customerStatus, idString } from "@/lib/validation/schemas";
import { computeCustomerMetrics } from "@/modules/finance/metrics";
import { writeAudit } from "@/lib/audit";
import { db } from "@/lib/db";

const listQuerySchema = z.object({
  opportunityId: idString.optional(),
  projectId: idString.optional(),
  status: customerStatus.optional(),
  ...pageQuery,
});

export const GET = withApi({ auth: true }, async ({ req, user }) => {
  if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
  const query = listQuerySchema.parse(Object.fromEntries(req.nextUrl.searchParams));
  const paging = pagedParams(query);
  const where = {
    userId: user.id,
    ...(query.opportunityId ? { opportunityId: query.opportunityId } : {}),
    ...(query.projectId ? { projectId: query.projectId } : {}),
    ...(query.status ? { status: query.status } : {}),
  };
  const rows = await db.customer.findMany({
    where,
    orderBy: { createdAt: "desc" },
    skip: paging?.skip,
    take: paging ? paging.take : 101,
  });
  const stats = { total: await db.customer.count({ where }) };

  // P1 wave 0.30.0 — derived revenue metrics, computed ONLY from real
  // received (ACTUAL COMPLETED) income attributed to the listed customers.
  // A customer that never paid has null first-revenue fields — the UI says
  // «هنوز نه», never a flattering zero or a prediction.
  const customerIds = rows.map((r) => r.id);
  const receivedTxs = customerIds.length
    ? await db.financialTransaction.findMany({
        where: {
          userId: user.id,
          customerId: { in: customerIds },
          type: "INCOME",
          status: "COMPLETED",
          kind: "ACTUAL",
        },
        select: { customerId: true, amount: true, occurredAt: true },
      })
    : [];
  const metrics = computeCustomerMetrics(
    rows.map((r) => ({ id: r.id, firstContactAt: r.firstContactAt })),
    receivedTxs.map((t) => ({
      customerId: t.customerId,
      type: "INCOME",
      status: "COMPLETED",
      kind: "ACTUAL",
      amount: t.amount,
      occurredAt: t.occurredAt,
    }))
  );

  if (paging) {
    const { items: customers, page, pageSize, hasMore } = pagedResult(rows, paging);
    return jsonOk({ customers, hasMore, page, pageSize, stats, metrics });
  }
  const { items: customers, hasMore } = withHasMore(rows, 100);
  return jsonOk({ customers, hasMore, stats, metrics });
});

export const POST = withApi(
  { auth: true, rateLimit: { max: 60, windowMs: 60_000, key: "customers" } },
  async ({ req, user }) => {
  if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
  const body = customerCreateSchema.parse(await req.json());
  const ip = clientIp(req);

  if (body.opportunityId) {
    const opportunity = await db.opportunity.findFirst({
      where: { id: body.opportunityId, userId: user.id },
      select: { id: true },
    });
    if (!opportunity) throw new ApiError(404, "OPPORTUNITY_NOT_FOUND", "فرصت یافت نشد.");
  }
  if (body.projectId) {
    const project = await db.project.findFirst({
      where: { id: body.projectId, userId: user.id },
      select: { id: true },
    });
    if (!project) throw new ApiError(404, "PROJECT_NOT_FOUND", "پروژه یافت نشد.");
  }

  const customer = await db.customer.create({
    data: {
      userId: user.id,
      displayName: body.displayName,
      contactNote: body.contactNote,
      source: body.source,
      acquisitionChannel: body.acquisitionChannel,
      status: body.status,
      opportunityId: body.opportunityId ?? null,
      projectId: body.projectId ?? null,
      firstContactAt: body.firstContactAt ? new Date(body.firstContactAt) : null,
      notes: body.notes,
    },
  });
  await writeAudit({
    userId: user.id,
    action: "customer.created",
    entity: "Customer",
    entityId: customer.id,
    ip,
  });
  return jsonOk({ customer });
});
