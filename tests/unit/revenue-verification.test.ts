/**
 * Unit tests — revenue verification levels (P1 wave 0.30.0, spec L1–L6).
 *
 * The invariants under test:
 * - The ladder is derived ONLY from real records; an empty ledger is L1.
 * - Predictions (ESTIMATED/POTENTIAL) NEVER promote the level; when they
 *   exist below L5 the result carries the explicit prediction note.
 * - Missing evidence is listed in ladder order and is never invented.
 * - The assembler maps raw rows to counters in ONE place (legacy kindless
 *   rows = ACTUAL; EXPENSE rows never count; untagged evidence never counts).
 */
import { describe, expect, it } from "vitest";
import {
  assembleRevenueVerificationInput,
  computeRevenueVerification,
  REVENUE_VERIFICATION_LABELS,
} from "@/modules/finance/verification";

describe("computeRevenueVerification — the honest ladder", () => {
  it("an empty ledger is L1 (assumption) with every rung missing", () => {
    const v = computeRevenueVerification({});
    expect(v.level).toBe(1);
    expect(v.label).toBe(REVENUE_VERIFICATION_LABELS[1]);
    expect(v.missing).toHaveLength(5);
    expect(v.predictionNote).toBeNull();
  });

  it("market evidence alone lifts to L2", () => {
    const v = computeRevenueVerification({ marketEvidenceCount: 1 });
    expect(v.level).toBe(2);
    expect(v.missing).toHaveLength(4);
    expect(v.missing.some((m) => m.includes("MARKET"))).toBe(false);
    expect(v.missing.some((m) => m.includes("مشتری"))).toBe(true);
  });

  it("customer evidence or a real customer row lifts to L3", () => {
    expect(computeRevenueVerification({ customerEvidenceCount: 2 }).level).toBe(3);
    expect(computeRevenueVerification({ customerCount: 1 }).level).toBe(3);
    expect(
      computeRevenueVerification({ marketEvidenceCount: 1, customerCount: 1 }).level
    ).toBe(3);
  });

  it("commercial intent lifts to L4", () => {
    const v = computeRevenueVerification({
      marketEvidenceCount: 1,
      customerCount: 1,
      intentEvidenceCount: 1,
    });
    expect(v.level).toBe(4);
    expect(v.predictionNote).toBeNull();
  });

  it("committed or invoiced money lifts to L5 — and clears the prediction note", () => {
    const v = computeRevenueVerification({
      intentEvidenceCount: 1,
      committedRevenue: 5_000_000,
      estimatedOrPotentialRevenue: 9_999_999,
    });
    expect(v.level).toBe(5);
    expect(v.predictionNote).toBeNull();
    expect(computeRevenueVerification({ invoicedRevenue: 1 }).level).toBe(5);
  });

  it("received money is the only path to L6 — and a skipped rung is still audited honestly", () => {
    const v = computeRevenueVerification({
      committedRevenue: 9_999_999,
      invoicedRevenue: 9_999_999,
      intentEvidenceCount: 5,
      customerCount: 5,
      marketEvidenceCount: 5,
    });
    expect(v.level).toBe(5);
    expect(computeRevenueVerification({ receivedRevenue: 1 }).level).toBe(6);
    // received-only L6: the level is real, but the skipped rungs stay listed —
    // money without any documented trail is exactly what the audit exists for
    const receivedOnly = computeRevenueVerification({ receivedRevenue: 100 });
    expect(receivedOnly.missing).toHaveLength(4);
    // a fully-fed ladder reaches L6 with zero gaps
    const full = computeRevenueVerification({
      marketEvidenceCount: 1,
      customerCount: 1,
      intentEvidenceCount: 1,
      committedRevenue: 1,
      receivedRevenue: 1,
    });
    expect(full.level).toBe(6);
    expect(full.missing).toHaveLength(0);
  });

  it("predictions below L5 carry the explicit prediction note — a forecast never promotes", () => {
    const v = computeRevenueVerification({
      estimatedOrPotentialRevenue: 500_000_000,
    });
    expect(v.level).toBe(1);
    expect(v.predictionNote).not.toBeNull();
    expect(v.predictionNote).toContain("ACTUAL COMPLETED");
  });

  it("rejects negative or fractional counters", () => {
    expect(() => computeRevenueVerification({ receivedRevenue: -1 })).toThrow();
    expect(() => computeRevenueVerification({ customerCount: 1.5 })).toThrow();
    expect(() => computeRevenueVerification({ intentEvidenceCount: -3 })).toThrow();
  });
});

describe("assembleRevenueVerificationInput — one mapping, tested", () => {
  it("maps the five income states; EXPENSE rows never count", () => {
    const input = assembleRevenueVerificationInput({
      transactions: [
        { type: "INCOME", status: "COMPLETED", kind: "ACTUAL", amount: 1_000_000, },
        { type: "INCOME", status: "PENDING", kind: "ACTUAL", amount: 400_000 },
        { type: "INCOME", status: "COMPLETED", kind: "COMMITTED", amount: 2_000_000 },
        { type: "INCOME", status: "PENDING", kind: "INVOICED", amount: 3_000_000 },
        { type: "INCOME", status: "COMPLETED", kind: "ESTIMATED", amount: 4_000_000 },
        { type: "INCOME", status: "COMPLETED", kind: "POTENTIAL", amount: 5_000_000 },
        { type: "EXPENSE", status: "COMPLETED", kind: "ACTUAL", amount: 999 },
        { type: "EXPENSE", status: "COMPLETED", kind: "INVOICED", amount: 777 },
      ],
    });
    expect(input.receivedRevenue).toBe(1_000_000);
    expect(input.committedRevenue).toBe(2_000_000);
    expect(input.invoicedRevenue).toBe(3_000_000);
    expect(input.estimatedOrPotentialRevenue).toBe(9_000_000);
  });

  it("legacy kindless rows behave as ACTUAL (backward compatible)", () => {
    const input = assembleRevenueVerificationInput({
      transactions: [
        { type: "INCOME", status: "COMPLETED", amount: 700_000 },
        { type: "INCOME", status: "PENDING", amount: 200_000 },
      ],
    });
    expect(input.receivedRevenue).toBe(700_000);
  });

  it("untagged (NONE/absent) evidence never counts; tagged evidence does", () => {
    const input = assembleRevenueVerificationInput({
      transactions: [],
      evidences: [
        { revenueSignal: "MARKET" },
        { revenueSignal: "MARKET" },
        { revenueSignal: "CUSTOMER" },
        { revenueSignal: "INTENT" },
        { revenueSignal: "NONE" },
        {},
      ],
    });
    expect(input.marketEvidenceCount).toBe(2);
    expect(input.customerEvidenceCount).toBe(1);
    expect(input.intentEvidenceCount).toBe(1);
  });

  it("deduplicates attributed customers by id", () => {
    const input = assembleRevenueVerificationInput({
      transactions: [],
      customers: [{ id: "c1" }, { id: "c1" }, { id: "c2" }, {}],
    });
    expect(input.customerCount).toBe(2);
  });

  it("end-to-end: real rows produce L6; the same rows without received money stay below 6", () => {
    const transactions = [
      { type: "INCOME", status: "COMPLETED", kind: "COMMITTED", amount: 10_000_000 },
      { type: "INCOME", status: "COMPLETED", kind: "ACTUAL", amount: 10_000_000 },
    ];
    const evidences = [{ revenueSignal: "INTENT" }, { revenueSignal: "CUSTOMER" }, { revenueSignal: "MARKET" }];
    const customers = [{ id: "c1" }];
    const withReceived = computeRevenueVerification(
      assembleRevenueVerificationInput({ transactions, evidences, customers })
    );
    expect(withReceived.level).toBe(6);
    expect(withReceived.missing).toHaveLength(0);

    const withoutReceived = computeRevenueVerification(
      assembleRevenueVerificationInput({
        transactions: transactions.filter((t) => t.kind !== "ACTUAL"),
        evidences,
        customers,
      })
    );
    expect(withoutReceived.level).toBe(5);
    expect(withoutReceived.missing).toHaveLength(1);
  });
});
