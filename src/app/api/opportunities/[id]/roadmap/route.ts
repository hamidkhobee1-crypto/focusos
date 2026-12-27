// GET /api/opportunities/[id]/roadmap — the deterministic First Customer
// Roadmap (§7.5) for one owned opportunity, P1 wave 0.31.0.
//
// The ladder is DERIVED, never stored, never AI-invented: it is computed
// from the user-written acquisition plan (§7.4) plus real ledger rows —
// attributed customers, user-tagged evidence revenue signals, attributed
// experiments, and attributed transactions in their five revenue states.
// Predictions (ESTIMATED/POTENTIAL) never complete a step; every unfinished
// step carries its own concrete next action, and the response's nextAction
// is the first unfinished step's — the user always has exactly one next move.

import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { parseAcquisitionPlan, computeAcquisitionPlanGaps } from "@/modules/opportunities/acquisition";
import { computeFirstCustomerRoadmap } from "@/modules/finance/roadmap";
import { db } from "@/lib/db";

export const GET = withApi<{ id: string }>({ auth: true }, async ({ params, user }) => {
  if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
  const { id } = params;

  const opportunity = await db.opportunity.findFirst({
    where: { id, userId: user.id },
    select: { id: true, title: true, acquisitionPlan: true, relatedIdeaId: true },
  });
  if (!opportunity) throw new ApiError(404, "OPPORTUNITY_NOT_FOUND", "فرصت یافت نشد.");

  const plan = parseAcquisitionPlan(opportunity.acquisitionPlan);
  const planGaps = computeAcquisitionPlanGaps(plan);

  const [customers, evidences, transactions, pilotExperiments, structuredFeedback] = await Promise.all([
    db.customer.findMany({
      where: { userId: user.id, opportunityId: id },
      select: { id: true, status: true, firstContactAt: true, notes: true },
    }),
    db.evidence.findMany({
      where: { userId: user.id, opportunityId: id, revenueSignal: { not: "NONE" } },
      select: { revenueSignal: true },
    }),
    db.financialTransaction.findMany({
      where: { userId: user.id, opportunityId: id },
      select: { type: true, status: true, kind: true, amount: true },
    }),
    db.experiment.count({
      where: { userId: user.id, opportunityId: id, status: { not: "PLANNED" } },
    }),
    // P1-W3 wave 0.32.0 — the structured post-sale feedback loop: real rows
    // recorded on THIS opportunity's customers. Attribution flows through
    // the customer row, so re-attributing a customer honestly moves its
    // feedback with it.
    db.customerFeedback.count({
      where: { userId: user.id, customer: { opportunityId: id } },
    }),
  ]);

  const receivedTxs = transactions.filter(
    (t) => t.type === "INCOME" && t.status === "COMPLETED" && (t.kind ?? "ACTUAL") === "ACTUAL"
  );
  const receivedRevenue = receivedTxs.reduce((sum, t) => sum + t.amount, 0);
  const committedRevenue = transactions
    .filter((t) => t.type === "INCOME" && (t.kind ?? "ACTUAL") === "COMMITTED")
    .reduce((sum, t) => sum + t.amount, 0);
  const invoicedRevenue = transactions
    .filter((t) => t.type === "INCOME" && (t.kind ?? "ACTUAL") === "INVOICED")
    .reduce((sum, t) => sum + t.amount, 0);

  const roadmap = computeFirstCustomerRoadmap({
    plan,
    customerCount: customers.length,
    contactedCount: customers.filter((c) => c.firstContactAt).length,
    customerFeedbackCount: customers.filter((c) => c.notes.trim().length > 0).length,
    activeCustomerCount: customers.filter((c) => c.status === "ACTIVE").length,
    marketEvidenceCount: evidences.filter((e) => e.revenueSignal === "MARKET").length,
    customerEvidenceCount: evidences.filter((e) => e.revenueSignal === "CUSTOMER").length,
    intentEvidenceCount: evidences.filter((e) => e.revenueSignal === "INTENT").length,
    structuredFeedbackCount: structuredFeedback,
    pilotExperimentCount: pilotExperiments,
    committedRevenue,
    invoicedRevenue,
    receivedRevenue,
    // One received row = one payment; a second one IS the repeat signal.
    receivedPaymentCount: receivedTxs.length,
  });

  return jsonOk({
    opportunityId: id,
    roadmap,
    planGaps,
    plan,
  });
});
