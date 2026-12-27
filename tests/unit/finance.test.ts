/**
 * Unit tests — finance calculation (integer minor units).
 * v2: strict six-way separation — Potential | Estimated | Received | Pending
 * receivables | Actual expenses | Net profit.
 */
import { describe, expect, it } from "vitest";
import { summarizeFinance } from "@/modules/finance/calc";

describe("finance summary (six-way separation)", () => {
  it("separates potential / estimated / received / pending / expenses / net", () => {
    const s = summarizeFinance([
      { type: "INCOME", status: "COMPLETED", kind: "ACTUAL", amount: 1_000_000 },
      { type: "INCOME", status: "PENDING", kind: "ACTUAL", amount: 500_000 },
      { type: "INCOME", status: "PENDING", kind: "ACTUAL", amount: 250_000 },
      { type: "INCOME", status: "PENDING", kind: "ESTIMATED", amount: 400_000 },
      { type: "INCOME", status: "PENDING", kind: "POTENTIAL", amount: 700_000 },
      { type: "EXPENSE", status: "COMPLETED", kind: "ACTUAL", amount: 300_000 },
      { type: "EXPENSE", status: "PENDING", kind: "ACTUAL", amount: 99_000 },
      { type: "EXPENSE", status: "COMPLETED", kind: "ESTIMATED", amount: 10_000 },
    ]);
    expect(s.potentialRevenue).toBe(700_000);
    expect(s.estimatedRevenue).toBe(400_000);
    expect(s.receivedRevenue).toBe(1_000_000);
    expect(s.pendingReceivables).toBe(750_000);
    expect(s.actualExpenses).toBe(300_000);
    expect(s.netProfit).toBe(700_000);
  });

  it("legacy rows without kind behave as ACTUAL (backward compatible)", () => {
    const s = summarizeFinance([
      { type: "INCOME", status: "COMPLETED", amount: 1_000_000 },
      { type: "INCOME", status: "PENDING", amount: 250_000 },
      { type: "EXPENSE", status: "COMPLETED", amount: 300_000 },
    ]);
    expect(s.receivedRevenue).toBe(1_000_000);
    expect(s.pendingReceivables).toBe(250_000);
    expect(s.potentialRevenue).toBe(0);
    expect(s.estimatedRevenue).toBe(0);
    expect(s.netProfit).toBe(700_000);
  });

  it("net profit uses received revenue only — never potentials or estimates", () => {
    const s = summarizeFinance([
      { type: "INCOME", status: "PENDING", kind: "POTENTIAL", amount: 9_999 },
      { type: "INCOME", status: "PENDING", kind: "ESTIMATED", amount: 8_888 },
      { type: "EXPENSE", status: "COMPLETED", kind: "ACTUAL", amount: 500 },
    ]);
    expect(s.netProfit).toBe(-500);
  });

  it("estimated/potential expenses never enter actual expenses", () => {
    const s = summarizeFinance([
      { type: "EXPENSE", status: "COMPLETED", kind: "ESTIMATED", amount: 500 },
      { type: "EXPENSE", status: "COMPLETED", kind: "POTENTIAL", amount: 700 },
    ]);
    expect(s.actualExpenses).toBe(0);
    expect(s.netProfit).toBe(0);
  });

  it("rejects negative or fractional amounts and unknown kinds", () => {
    expect(() => summarizeFinance([{ type: "INCOME", status: "COMPLETED", amount: -5 }])).toThrow();
    expect(() => summarizeFinance([{ type: "INCOME", status: "COMPLETED", amount: 1.5 }])).toThrow();
    expect(() =>
      summarizeFinance([{ type: "INCOME", status: "COMPLETED", kind: "FAKE" as never, amount: 5 }])
    ).toThrow();
  });
});

// ── P1 wave 0.30.0 — the spec's five revenue states: COMMITTED / INVOICED ──
describe("finance summary (five revenue states, 0.30.0)", () => {
  it("keeps committed and invoiced in their own buckets — never in received or net", () => {
    const s = summarizeFinance([
      { type: "INCOME", status: "COMPLETED", kind: "COMMITTED", amount: 10_000_000 },
      { type: "INCOME", status: "PENDING", kind: "INVOICED", amount: 4_000_000 },
      { type: "INCOME", status: "COMPLETED", kind: "ACTUAL", amount: 2_500_000 },
      { type: "EXPENSE", status: "COMPLETED", kind: "ACTUAL", amount: 300_000 },
    ]);
    expect(s.committedRevenue).toBe(10_000_000);
    expect(s.invoicedRevenue).toBe(4_000_000);
    expect(s.receivedRevenue).toBe(2_500_000);
    expect(s.actualExpenses).toBe(300_000);
    expect(s.netProfit).toBe(2_200_000);
  });

  it("a signed contract is real but is NOT received money — predictions never become revenue", () => {
    const s = summarizeFinance([
      { type: "INCOME", status: "COMPLETED", kind: "COMMITTED", amount: 999_999 },
      { type: "INCOME", status: "COMPLETED", kind: "ESTIMATED", amount: 888_888 },
      { type: "INCOME", status: "COMPLETED", kind: "POTENTIAL", amount: 777_777 },
    ]);
    expect(s.receivedRevenue).toBe(0);
    expect(s.pendingReceivables).toBe(0);
    expect(s.committedRevenue).toBe(999_999);
    expect(s.estimatedRevenue).toBe(888_888);
    expect(s.potentialRevenue).toBe(777_777);
    expect(s.netProfit).toBe(0);
  });

  it("committed/invoiced expenses never enter actual expenses", () => {
    const s = summarizeFinance([
      { type: "EXPENSE", status: "COMPLETED", kind: "COMMITTED", amount: 500 },
      { type: "EXPENSE", status: "PENDING", kind: "INVOICED", amount: 700 },
    ]);
    expect(s.actualExpenses).toBe(0);
    expect(s.committedRevenue).toBe(0);
    expect(s.invoicedRevenue).toBe(0);
    expect(s.netProfit).toBe(0);
  });

  it("invoiced income stays in the invoiced bucket regardless of settlement status", () => {
    const s = summarizeFinance([
      { type: "INCOME", status: "COMPLETED", kind: "INVOICED", amount: 1_000 },
      { type: "INCOME", status: "PENDING", kind: "INVOICED", amount: 2_000 },
    ]);
    expect(s.invoicedRevenue).toBe(3_000);
    expect(s.receivedRevenue).toBe(0);
    expect(s.pendingReceivables).toBe(0);
  });
});
