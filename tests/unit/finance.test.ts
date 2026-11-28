/**
 * Unit tests — finance calculation (integer minor units).
 */
import { describe, expect, it } from "vitest";
import { summarizeFinance } from "@/modules/finance/calc";

describe("finance summary", () => {
  it("separates potential / received / pending / expenses / net", () => {
    const s = summarizeFinance([
      { type: "INCOME", status: "COMPLETED", amount: 1_000_000 },
      { type: "INCOME", status: "PENDING", amount: 500_000 },
      { type: "INCOME", status: "PENDING", amount: 250_000 },
      { type: "EXPENSE", status: "COMPLETED", amount: 300_000 },
      { type: "EXPENSE", status: "PENDING", amount: 99_000 },
    ]);
    expect(s.potentialRevenue).toBe(1_750_000);
    expect(s.receivedRevenue).toBe(1_000_000);
    expect(s.pendingReceivables).toBe(750_000);
    expect(s.actualExpenses).toBe(300_000);
    expect(s.netProfit).toBe(700_000);
  });

  it("net profit uses received revenue only — never potentials", () => {
    const s = summarizeFinance([
      { type: "INCOME", status: "PENDING", amount: 9_999 },
      { type: "EXPENSE", status: "COMPLETED", amount: 500 },
    ]);
    expect(s.netProfit).toBe(-500);
  });

  it("rejects negative or fractional amounts", () => {
    expect(() => summarizeFinance([{ type: "INCOME", status: "COMPLETED", amount: -5 }])).toThrow();
    expect(() => summarizeFinance([{ type: "INCOME", status: "COMPLETED", amount: 1.5 }])).toThrow();
  });
});
