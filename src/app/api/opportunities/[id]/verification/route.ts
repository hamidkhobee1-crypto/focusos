// GET /api/opportunities/[id]/verification — the deterministic revenue
// verification level (L1–L6) for one owned opportunity.
//
// P1 wave 0.30.0. The level is DERIVED, never stored, never AI-invented:
// it is computed from the records that really exist and are attributed to
// this opportunity — transactions (five revenue states), evidence rows the
// user tagged with a revenueSignal, and customers on record. Predictions
// (ESTIMATED/POTENTIAL) never promote the level; missing evidence is listed
// explicitly so the user always knows what would move the needle.

import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import {
  assembleRevenueVerificationInput,
  computeRevenueVerification,
} from "@/modules/finance/verification";
import { db } from "@/lib/db";

export const GET = withApi<{ id: string }>({ auth: true }, async ({ params, user }) => {
  if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
  const { id } = params;

  const opportunity = await db.opportunity.findFirst({
    where: { id, userId: user.id },
    select: { id: true, title: true, relatedIdeaId: true },
  });
  if (!opportunity) throw new ApiError(404, "OPPORTUNITY_NOT_FOUND", "فرصت یافت نشد.");

  const [transactions, evidences, customers] = await Promise.all([
    db.financialTransaction.findMany({
      where: { userId: user.id, opportunityId: id },
      select: { type: true, status: true, kind: true, amount: true },
    }),
    db.evidence.findMany({
      where: { userId: user.id, opportunityId: id, revenueSignal: { not: "NONE" } },
      select: { revenueSignal: true },
    }),
    db.customer.findMany({
      where: { userId: user.id, opportunityId: id },
      select: { id: true },
    }),
  ]);

  const input = assembleRevenueVerificationInput({
    transactions: transactions.map((t) => ({
      type: t.type,
      status: t.status,
      kind: t.kind ?? undefined,
      amount: t.amount,
    })),
    evidences: evidences.map((e) => ({ revenueSignal: e.revenueSignal })),
    customers: customers.map((c) => ({ id: c.id })),
  });
  const verification = computeRevenueVerification(input);

  return jsonOk({
    opportunityId: id,
    verification,
    sums: {
      receivedRevenue: input.receivedRevenue,
      committedRevenue: input.committedRevenue,
      invoicedRevenue: input.invoicedRevenue,
      estimatedOrPotentialRevenue: input.estimatedOrPotentialRevenue,
      marketEvidenceCount: input.marketEvidenceCount,
      customerEvidenceCount: input.customerEvidenceCount,
      intentEvidenceCount: input.intentEvidenceCount,
      customerCount: input.customerCount,
    },
  });
});
