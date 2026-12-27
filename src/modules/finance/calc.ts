/**
 * Financial calculations — pure, integer-only (minor currency units), tested.
 *
 * Revenue states (P1 wave 0.30.0 — the spec's five revenue states):
 *   Estimated Revenue   | INCOME  kind=ESTIMATED  (any status)
 *   Potential Revenue   | INCOME  kind=POTENTIAL  (any status)
 *   Committed Revenue   | INCOME  kind=COMMITTED  (any status)
 *   Invoiced Revenue    | INCOME  kind=INVOICED   (any status)
 *   Received Revenue    | INCOME  kind=ACTUAL     status=COMPLETED
 *   Pending Receivables | INCOME  kind=ACTUAL     status=PENDING
 *   Actual Expenses     | EXPENSE kind=ACTUAL     status=COMPLETED
 *   Net Profit          | Received Revenue − Actual Expenses (never predictions)
 *
 * A transaction lives in exactly ONE state; progression (committed →
 * invoiced → received) is recorded by updating the SAME row's kind, never by
 * duplicating rows — so the buckets never double-count one deal. Legacy rows
 * (created before `kind` existed) default to ACTUAL, preserving historical
 * received/pending/expense totals. EXPENSE rows may carry the non-ACTUAL
 * kinds for symmetry, but no bucket consumes them — a committed expense is
 * not an actual cost and net profit never sees it. Received revenue comes
 * ONLY from COMPLETED ACTUAL income: a prediction, whatever its size, never
 * becomes revenue by sitting in the ledger.
 */

export type FinanceKind = "ACTUAL" | "ESTIMATED" | "POTENTIAL" | "COMMITTED" | "INVOICED";

export interface FinanceTxLite {
  type: "INCOME" | "EXPENSE";
  status: "PENDING" | "COMPLETED";
  kind?: FinanceKind; // absent (legacy) = ACTUAL
  amount: number; // integer minor units
}

export interface FinanceSummary {
  potentialRevenue: number;
  estimatedRevenue: number;
  committedRevenue: number;
  invoicedRevenue: number;
  receivedRevenue: number;
  pendingReceivables: number;
  actualExpenses: number;
  netProfit: number;
}

const KINDS: ReadonlySet<string> = new Set([
  "ACTUAL",
  "ESTIMATED",
  "POTENTIAL",
  "COMMITTED",
  "INVOICED",
]);

export function summarizeFinance(txs: FinanceTxLite[]): FinanceSummary {
  let potential = 0;
  let estimated = 0;
  let committed = 0;
  let invoiced = 0;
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
      else if (kind === "COMMITTED") committed += t.amount;
      else if (kind === "INVOICED") invoiced += t.amount;
      else if (t.status === "COMPLETED") received += t.amount;
      else pending += t.amount;
    } else if (t.type === "EXPENSE" && kind === "ACTUAL" && t.status === "COMPLETED") {
      expenses += t.amount;
    }
  }
  return {
    potentialRevenue: potential,
    estimatedRevenue: estimated,
    committedRevenue: committed,
    invoicedRevenue: invoiced,
    receivedRevenue: received,
    pendingReceivables: pending,
    actualExpenses: expenses,
    netProfit: received - expenses,
  };
}
