/**
 * Unit tests — customer revenue metrics (P1 wave 0.30.0).
 *
 * Honesty invariants:
 * - Only received (ACTUAL COMPLETED) income enters the numbers.
 * - A customer that never paid has null first-revenue fields — never a
 *   flattering zero, never a prediction.
 * - ARPC counts only PAYING customers; free riders never dilute it.
 * - timeToFirstRevenue is null when either endpoint is missing.
 */
import { describe, expect, it } from "vitest";
import { computeCustomerMetrics } from "@/modules/finance/metrics";

describe("computeCustomerMetrics", () => {
  const baseTx = (over: Partial<Parameters<typeof computeCustomerMetrics>[1][number]>) => ({
    customerId: "c1",
    type: "INCOME",
    status: "COMPLETED",
    kind: "ACTUAL",
    amount: 1_000_000,
    occurredAt: "2026-12-01T00:00:00.000Z",
    ...over,
  });

  it("a customer that never paid has no first-revenue metrics — null, not zero", () => {
    const m = computeCustomerMetrics(
      [{ id: "c1", firstContactAt: "2026-11-01T00:00:00.000Z" }],
      []
    );
    const row = m.perCustomer["c1"];
    expect(row.receivedRevenue).toBe(0);
    expect(row.receivedCount).toBe(0);
    expect(row.firstRevenueAt).toBeNull();
    expect(row.timeToFirstRevenueMs).toBeNull();
    expect(m.payingCustomers).toBe(0);
    expect(m.arpc).toBe(0);
  });

  it("first/repeat revenue and time-to-first-revenue derive from real received rows", () => {
    const m = computeCustomerMetrics(
      [{ id: "c1", firstContactAt: "2026-11-01T00:00:00.000Z" }],
      [
        baseTx({ amount: 2_000_000, occurredAt: "2026-12-01T00:00:00.000Z" }),
        baseTx({ amount: 1_000_000, occurredAt: "2027-01-05T00:00:00.000Z" }),
        baseTx({ amount: 500_000, occurredAt: "2027-02-10T00:00:00.000Z" }),
      ]
    );
    const row = m.perCustomer["c1"];
    expect(row.receivedRevenue).toBe(3_500_000);
    expect(row.receivedCount).toBe(3);
    expect(row.firstRevenueAt).toBe("2026-12-01T00:00:00.000Z");
    expect(row.repeatRevenue).toBe(1_500_000);
    // 2026-11-01 → 2026-12-01 = 30 days
    expect(row.timeToFirstRevenueMs).toBe(30 * 24 * 60 * 60 * 1000);
    expect(m.payingCustomers).toBe(1);
    expect(m.arpc).toBe(3_500_000);
  });

  it("pending, estimated, potential and committed income never count as received", () => {
    const m = computeCustomerMetrics(
      [{ id: "c1" }],
      [
        baseTx({ status: "PENDING", amount: 9_999 }),
        baseTx({ kind: "ESTIMATED", amount: 8_888 }),
        baseTx({ kind: "POTENTIAL", amount: 7_777 }),
        baseTx({ kind: "COMMITTED", amount: 6_666 }),
        baseTx({ kind: "INVOICED", amount: 5_555 }),
        baseTx({ type: "EXPENSE", amount: 444 }),
      ]
    );
    expect(m.perCustomer["c1"].receivedRevenue).toBe(0);
    expect(m.payingCustomers).toBe(0);
    expect(m.arpc).toBe(0);
  });

  it("ARPC divides by paying customers only — a never-paying customer does not dilute", () => {
    const m = computeCustomerMetrics(
      [{ id: "payer", firstContactAt: null }, { id: "ghost" }],
      [
        baseTx({ customerId: "payer", amount: 3_000_000 }),
        baseTx({ customerId: "payer", amount: 1_000_000 }),
      ]
    );
    expect(m.payingCustomers).toBe(1);
    expect(m.arpc).toBe(4_000_000);
    expect(m.perCustomer["ghost"].firstRevenueAt).toBeNull();
  });

  it("unattributed transactions (customerId null) belong to no customer", () => {
    const m = computeCustomerMetrics(
      [{ id: "c1" }],
      [baseTx({ customerId: null, amount: 5_000_000 })]
    );
    expect(m.perCustomer["c1"].receivedRevenue).toBe(0);
    expect(m.payingCustomers).toBe(0);
  });

  it("time-to-first-revenue is null when firstContactAt is missing", () => {
    const m = computeCustomerMetrics(
      [{ id: "c1", firstContactAt: null }],
      [baseTx({ amount: 100 })]
    );
    expect(m.perCustomer["c1"].firstRevenueAt).not.toBeNull();
    expect(m.perCustomer["c1"].timeToFirstRevenueMs).toBeNull();
  });

  it("rejects negative or fractional amounts", () => {
    expect(() =>
      computeCustomerMetrics([{ id: "c1" }], [baseTx({ amount: -5 })])
    ).toThrow();
    expect(() =>
      computeCustomerMetrics([{ id: "c1" }], [baseTx({ amount: 1.5 })])
    ).toThrow();
  });
});
