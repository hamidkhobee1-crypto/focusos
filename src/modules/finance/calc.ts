/**
 * Financial calculations — pure, integer-only (minor currency units), tested.
 * Distinctions mandated by the spec:
 *   Potential Revenue | Received Revenue | Pending Receivables | Actual Expenses | Net Profit
 * Net Profit = Received Revenue − Actual Expenses (never potentials).
 */

export interface FinanceTxLite {
  type: "INCOME" | "EXPENSE";
  status: "PENDING" | "COMPLETED";
  amount: number; // integer minor units
}

export interface FinanceSummary {
  potentialRevenue: number;
  receivedRevenue: number;
  pendingReceivables: number;
  actualExpenses: number;
  netProfit: number;
}

export function summarizeFinance(txs: FinanceTxLite[]): FinanceSummary {
  let potential = 0;
  let received = 0;
  let pending = 0;
  let expenses = 0;
  for (const t of txs) {
    if (!Number.isInteger(t.amount) || t.amount < 0) {
      throw new Error("amount must be a non-negative integer (minor units)");
    }
    if (t.type === "INCOME") {
      potential += t.amount;
      if (t.status === "COMPLETED") received += t.amount;
      else pending += t.amount;
    } else if (t.type === "EXPENSE" && t.status === "COMPLETED") {
      expenses += t.amount;
    }
  }
  return {
    potentialRevenue: potential,
    receivedRevenue: received,
    pendingReceivables: pending,
    actualExpenses: expenses,
    netProfit: received - expenses,
  };
}
