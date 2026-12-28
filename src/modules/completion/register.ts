/**
 * The register's server-side assembly (P2 wave 0.34.0). READS ONLY — every
 * query here is a bounded, user-scoped find/groupBy; nothing is written,
 * updated, deleted or completed. The one write-free guarantee is pinned by
 * an integration test that counts the user's rows before and after.
 *
 * Reuse over reinvention (the wave contract: no parallel engines):
 *  - the ladder items come from the REAL verification engine
 *    (assembleRevenueVerificationInput + computeRevenueVerification);
 *  - the escalation items come from the REAL adaptive summary
 *    (adaptiveSummary.escalatedTasks — the same bounded derivation the
 *    «اجرا و یادگیری» page shows, not a second opinion);
 *  - open money uses the calc.ts contract exactly: only
 *    (COMMITTED | INVOICED | ACTUAL+PENDING) is an unsettled promise. The
 *    schema's `kind` is non-nullable (the 0.30.0 migration backfilled the
 *    default ACTUAL into every pre-existing row), so no legacy branch is
 *    needed here — the pure builder still tolerates an absent kind for
 *    defense in depth, mirroring calc.ts's `?? "ACTUAL"`.
 */
import { db } from "@/lib/db";
import { adaptiveSummary } from "@/modules/execution/attempts";
import {
  assembleRevenueVerificationInput,
  computeRevenueVerification,
} from "@/modules/finance/verification";
import {
  buildCompletionRegister,
  type CompletionRegister,
  type GuardianCustomer,
  type GuardianLadderOpportunity,
  type GuardianReceivable,
} from "./guardian";

/** Bounded reads — the register answers from the worst (oldest) rows first,
 * never scans unbounded history. */
const RECEIVABLES_TAKE = 100;
const EXPERIMENTS_TAKE = 50;
const CUSTOMERS_TAKE = 100;
const ACTED_OPPORTUNITIES_TAKE = 20;
const MILESTONES_TAKE = 20;
const TASKS_TAKE = 20;

export async function getCompletionRegister(userId: string): Promise<CompletionRegister> {
  const now = new Date();

  // ── MONEY — open income rows through the calc.ts contract ──
  const receivableRows = await db.financialTransaction.findMany({
    where: {
      userId,
      type: "INCOME",
      OR: [
        { kind: { in: ["COMMITTED", "INVOICED"] } },
        { kind: "ACTUAL", status: "PENDING" },
      ],
    },
    select: {
      id: true,
      kind: true,
      status: true,
      amount: true,
      currency: true,
      occurredAt: true,
      description: true,
      customer: { select: { displayName: true } },
      opportunity: { select: { title: true } },
    },
    orderBy: { occurredAt: "asc" },
    take: RECEIVABLES_TAKE,
  });

  // ── EXECUTION — stalled experiments, past-due milestones/tasks ──
  const experimentRows = await db.experiment.findMany({
    where: { userId, status: { in: ["PLANNED", "RUNNING"] } },
    select: { id: true, title: true, status: true, createdAt: true, startedAt: true, result: true },
    orderBy: { createdAt: "asc" },
    take: EXPERIMENTS_TAKE,
  });

  const milestoneRows = await db.projectMilestone.findMany({
    where: { userId, status: "OPEN", dueDate: { lt: now } },
    select: { id: true, title: true, projectId: true, dueDate: true, project: { select: { title: true } } },
    orderBy: { dueDate: "asc" },
    take: MILESTONES_TAKE,
  });

  const taskRows = await db.task.findMany({
    where: { userId, status: { notIn: ["DONE", "CANCELLED"] }, dueDate: { lt: now } },
    select: { id: true, title: true, dueDate: true },
    orderBy: { dueDate: "asc" },
    take: TASKS_TAKE,
  });

  // ── EXECUTION (reuse) — escalations where the adaptive engine stopped ──
  const adaptive = await adaptiveSummary(userId);

  // ── MARKET — leads/active customers + per-opportunity ladder (real engine) ──
  const customerRows = await db.customer.findMany({
    where: { userId, status: { in: ["LEAD", "ACTIVE"] } },
    select: { id: true, displayName: true, status: true, createdAt: true, firstContactAt: true },
    orderBy: { createdAt: "asc" },
    take: CUSTOMERS_TAKE,
  });

  // Per-customer received counts — a plain bounded-column read + JS count
  // (groupBy's generated typing fights the aggregate select; the read is
  // one column and stays honest).
  const receivedRows = await db.financialTransaction.findMany({
    where: {
      userId,
      type: "INCOME",
      status: "COMPLETED",
      kind: "ACTUAL",
      customerId: { not: null },
    },
    select: { customerId: true },
  });
  const receivedByCustomer = new Map<string, number>();
  for (const r of receivedRows) {
    if (r.customerId) receivedByCustomer.set(r.customerId, (receivedByCustomer.get(r.customerId) ?? 0) + 1);
  }

  const actedRows = await db.opportunity.findMany({
    where: { userId, status: "ACTED" },
    select: { id: true, title: true },
    orderBy: { updatedAt: "desc" },
    take: ACTED_OPPORTUNITIES_TAKE,
  });
  const actedIds = actedRows.map((o) => o.id);
  const [actedTxs, actedEvidences, actedCustomers] = actedIds.length
    ? await Promise.all([
        db.financialTransaction.findMany({
          where: { userId, opportunityId: { in: actedIds } },
          select: { opportunityId: true, type: true, status: true, kind: true, amount: true },
        }),
        db.evidence.findMany({
          where: { userId, opportunityId: { in: actedIds }, revenueSignal: { not: "NONE" } },
          select: { opportunityId: true, revenueSignal: true },
        }),
        db.customer.findMany({
          where: { userId, opportunityId: { in: actedIds } },
          select: { opportunityId: true, id: true },
        }),
      ])
    : [[], [], []];

  const ladders: GuardianLadderOpportunity[] = actedRows.map((o) => {
    const input = assembleRevenueVerificationInput({
      transactions: actedTxs
        .filter((t) => t.opportunityId === o.id)
        .map((t) => ({ type: t.type, status: t.status, kind: t.kind ?? undefined, amount: t.amount })),
      evidences: actedEvidences
        .filter((e) => e.opportunityId === o.id)
        .map((e) => ({ revenueSignal: e.revenueSignal })),
      customers: actedCustomers
        .filter((c) => c.opportunityId === o.id)
        .map((c) => ({ id: c.id })),
    });
    const verification = computeRevenueVerification(input);
    return {
      id: o.id,
      title: o.title,
      level: verification.level,
      levelLabel: verification.label,
      missing: verification.missing,
    };
  });

  const customers: GuardianCustomer[] = customerRows.map((c) => ({
    id: c.id,
    displayName: c.displayName,
    status: c.status as "LEAD" | "ACTIVE" | "CHURNED",
    createdAt: c.createdAt,
    firstContactAt: c.firstContactAt,
    receivedCount: receivedByCustomer.get(c.id) ?? 0,
  }));

  return buildCompletionRegister({
    now,
    receivables: receivableRows.map((t) => ({
      id: t.id,
      kind: t.kind as GuardianReceivable["kind"],
      status: t.status as "PENDING" | "COMPLETED",
      amount: t.amount,
      currency: t.currency,
      occurredAt: t.occurredAt,
      description: t.description,
      customerName: t.customer?.displayName ?? null,
      opportunityTitle: t.opportunity?.title ?? null,
    })),
    experiments: experimentRows.map((e) => ({
      id: e.id,
      title: e.title,
      status: e.status as "PLANNED" | "RUNNING",
      createdAt: e.createdAt,
      startedAt: e.startedAt,
      hasResult: e.result.trim().length > 0,
    })),
    customers,
    ladders,
    milestones: milestoneRows
      .filter((m) => m.dueDate !== null)
      .map((m) => ({
        id: m.id,
        title: m.title,
        projectId: m.projectId,
        projectName: m.project.title,
        dueDate: m.dueDate as Date,
      })),
    tasks: taskRows
      .filter((t) => t.dueDate !== null)
      .map((t) => ({ id: t.id, title: t.title, dueDate: t.dueDate as Date })),
    escalatedTasks: adaptive.escalatedTasks.map((e) => ({
      taskId: e.taskId,
      taskTitle: e.taskTitle,
      failedStrategyClusters: e.failedStrategyClusters.length,
    })),
  });
}
