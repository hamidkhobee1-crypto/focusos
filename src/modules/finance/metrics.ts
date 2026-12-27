/**
 * Customer revenue metrics (P1 wave 0.30.0) — derived ONLY from real ledger
 * rows. Every metric answers "what actually happened", never "what do we
 * hope": predicted/committed/invoiced money never enters these numbers, and
 * a customer with no received revenue has NO first-revenue metrics — the
 * fields stay null and the UI says "not yet", it does not show a flattering
 * zero.
 *
 *   firstRevenueAt        — first ACTUAL COMPLETED income attributed to the customer
 *   receivedRevenue       — sum of received income attributed to the customer
 *   receivedCount         — number of received transactions
 *   repeatRevenue         — received income AFTER the first received payment
 *   timeToFirstRevenueMs  — firstContactAt → firstRevenueAt (null when either side missing)
 *   arpc                  — total received / customers that actually paid (none paid → 0)
 */

export interface CustomerMetricsLite {
  id: string;
  firstContactAt?: Date | string | null;
}

export interface CustomerMetricsTxLite {
  customerId: string | null;
  type: string; // INCOME | EXPENSE
  status: string; // PENDING | COMPLETED
  kind?: string; // absent (legacy) = ACTUAL
  amount: number;
  occurredAt: Date | string;
}

export interface CustomerRevenueMetrics {
  receivedRevenue: number;
  receivedCount: number;
  firstRevenueAt: string | null; // ISO
  repeatRevenue: number;
  timeToFirstRevenueMs: number | null;
}

export interface CustomerMetricsSummary {
  perCustomer: Record<string, CustomerRevenueMetrics>;
  /** Average revenue per PAYING customer — customers that never paid never dilute it. */
  arpc: number;
  /** Customers that actually paid at least once. */
  payingCustomers: number;
}

function toMs(v: Date | string | null | undefined): number | null {
  if (v === null || v === undefined) return null;
  const d = v instanceof Date ? v : new Date(v);
  const ms = d.getTime();
  return Number.isNaN(ms) ? null : ms;
}

export function computeCustomerMetrics(
  customers: CustomerMetricsLite[],
  transactions: CustomerMetricsTxLite[]
): CustomerMetricsSummary {
  const perCustomer: Record<string, CustomerRevenueMetrics> = {};
  for (const c of customers) {
    perCustomer[c.id] = {
      receivedRevenue: 0,
      receivedCount: 0,
      firstRevenueAt: null,
      repeatRevenue: 0,
      timeToFirstRevenueMs: null,
    };
  }

  // received INCOME transactions grouped per customer, chronological
  const receivedByCustomer = new Map<string, { ms: number; amount: number }[]>();
  let totalReceived = 0;
  let payingCustomers = 0;

  for (const t of transactions) {
    if (!t.customerId || t.type !== "INCOME") continue;
    const kind = t.kind ?? "ACTUAL";
    if (kind !== "ACTUAL" || t.status !== "COMPLETED") continue;
    if (!Number.isInteger(t.amount) || t.amount < 0) {
      throw new Error("amount must be a non-negative integer (minor units)");
    }
    const ms = toMs(t.occurredAt);
    if (ms === null) continue;
    const list = receivedByCustomer.get(t.customerId) ?? [];
    list.push({ ms, amount: t.amount });
    receivedByCustomer.set(t.customerId, list);
    const row = perCustomer[t.customerId];
    if (row) {
      row.receivedRevenue += t.amount;
      row.receivedCount += 1;
    }
  }

  for (const c of customers) {
    const row = perCustomer[c.id];
    if (!row || row.receivedCount === 0) continue;
    payingCustomers += 1;
    totalReceived += row.receivedRevenue;

    const times = (receivedByCustomer.get(c.id) ?? []).slice().sort((a, b) => a.ms - b.ms);
    const firstMs = times[0]?.ms ?? null;
    row.firstRevenueAt = firstMs !== null ? new Date(firstMs).toISOString() : null;
    row.repeatRevenue =
      times.length > 1 ? times.slice(1).reduce((sum, x) => sum + x.amount, 0) : 0;
    const contactMs = toMs(c.firstContactAt);
    row.timeToFirstRevenueMs =
      firstMs !== null && contactMs !== null ? Math.max(0, firstMs - contactMs) : null;
  }

  return {
    perCustomer,
    arpc: payingCustomers > 0 ? Math.floor(totalReceived / payingCustomers) : 0,
    payingCustomers,
  };
}
