/**
 * Financial calculations — pure, integer-only (minor currency units), tested.
 *
 * Six-way separation mandated by the spec (v2 — adds Estimated Revenue):
 *   Potential Revenue  | INCOME  kind=POTENTIAL  (any status)
 *   Estimated Revenue  | INCOME  kind=ESTIMATED (any status)
 *   Received Revenue   | INCOME  kind=ACTUAL    status=COMPLETED
 *   Pending Receivables| INCOME  kind=ACTUAL    status=PENDING
 *   Actual Expenses    | EXPENSE kind=ACTUAL    status=COMPLETED
 *   Net Profit         | Received Revenue − Actual Expenses (never potentials)
 *
 * Legacy rows (created before `kind` existed) default to ACTUAL, so historical
 * received/pending/expense totals are preserved by this migration.
 */

export type FinanceKind = "ACTUAL" | "ESTIMATED" | "POTENTIAL";

export interface FinanceTxLite {
  type: "INCOME" | "EXPENSE";
  status: "PENDING" | "COMPLETED";
  kind?: FinanceKind; // absent (legacy) = ACTUAL
  amount: number; // integer minor units
}

export interface FinanceSummary {
  potentialRevenue: number;
  estimatedRevenue: number;
  receivedRevenue: number;
  pendingReceivables: number;
  actualExpenses: number;
  netProfit: number;
}

const KINDS: ReadonlySet<string> = new Set(["ACTUAL", "ESTIMATED", "POTENTIAL"]);

export function summarizeFinance(txs: FinanceTxLite[]): FinanceSummary {
  let potential = 0;
  let estimated = 0;
  let received = 0;
  let pending = 0;
  let expenses = 0;
  for (const t of txs) {
    if (!Number.isInteger(t.amount) || t.amount < 0) {
      throw new Error("amount must be a non-negative integer (minor units)");
    }
    const kind = t.kind ?? "ACTUAL";
    if (!KINDS.has(kind)) {
      throw new Error(`unknown finance kind: ${kind}`);
    }
    if (t.type === "INCOME") {
      if (kind === "POTENTIAL") potential += t.amount;
      else if (kind === "ESTIMATED") estimated += t.amount;
      else if (t.status === "COMPLETED") received += t.amount;
      else pending += t.amount;
    } else if (t.type === "EXPENSE" && kind === "ACTUAL" && t.status === "COMPLETED") {
      expenses += t.amount;
    }
  }
  return {
    potentialRevenue: potential,
    estimatedRevenue: estimated,
    receivedRevenue: received,
    pendingReceivables: pending,
    actualExpenses: expenses,
    netProfit: received - expenses,
  };
}
