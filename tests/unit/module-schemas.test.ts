/**
 * Unit tests — validation schemas for the finance / risk / experiment /
 * decision modules added in the product-evolution phase. These schemas are
 * the API input contract; everything else is rejected with 400.
 */
import { describe, expect, it } from "vitest";
import {
  decisionUpdateSchema,
  experimentCreateSchema,
  experimentUpdateSchema,
  financeTxCreateSchema,
  financeTxUpdateSchema,
  requiredDate,
  riskCreateSchema,
  riskUpdateSchema,
} from "@/lib/validation/schemas";

describe("financeTxCreateSchema", () => {
  const valid = {
    type: "INCOME",
    amount: 1_500_000,
    occurredAt: "2026-12-01T10:00:00.000Z",
  };

  it("accepts a minimal valid transaction with defaults", () => {
    const parsed = financeTxCreateSchema.parse(valid);
    expect(parsed.status).toBe("COMPLETED"); // default — received revenue
    expect(parsed.category).toBe("");
    expect(parsed.description).toBe("");
    expect(parsed.projectId).toBeUndefined();
  });

  it("rejects negative, zero and fractional amounts", () => {
    for (const amount of [-100, 0, 10.5]) {
      expect(() => financeTxCreateSchema.parse({ ...valid, amount })).toThrow();
    }
  });

  it("rejects amounts above the safe cap", () => {
    expect(() => financeTxCreateSchema.parse({ ...valid, amount: 2_000_000_000_000 })).toThrow();
  });

  it("rejects an unparseable date", () => {
    expect(() => financeTxCreateSchema.parse({ ...valid, occurredAt: "not-a-date" })).toThrow();
  });

  it("rejects an unknown type", () => {
    expect(() => financeTxCreateSchema.parse({ ...valid, type: "GIFT" })).toThrow();
  });

  it("update schema accepts partial input and never applies defaults", () => {
    const parsed = financeTxUpdateSchema.parse({ description: "سایت‌ساز" });
    // Absent fields stay undefined — a partial PATCH must not silently flip
    // a PENDING transaction back to COMPLETED (real-money rule).
    expect(parsed.status).toBeUndefined();
    expect(parsed.type).toBeUndefined();
    expect(parsed.amount).toBeUndefined();
    expect(parsed.description).toBe("سایت‌ساز");
    const withStatus = financeTxUpdateSchema.parse({ status: "PENDING" });
    expect(withStatus.status).toBe("PENDING");
  });
});

describe("riskCreateSchema", () => {
  it("accepts a valid risk with defaults", () => {
    const parsed = riskCreateSchema.parse({ title: "نبود تقاضای معتبر" });
    expect(parsed.probability).toBe(3);
    expect(parsed.impact).toBe(3);
    expect(parsed.status).toBe("OPEN");
  });

  it("rejects probability/impact outside 1..5", () => {
    expect(() => riskCreateSchema.parse({ title: "ریسک تست", probability: 0 })).toThrow();
    expect(() => riskCreateSchema.parse({ title: "ریسک تست", probability: 6 })).toThrow();
    expect(() => riskCreateSchema.parse({ title: "ریسک تست", impact: 7 })).toThrow();
  });

  it("rejects a too-short title", () => {
    expect(() => riskCreateSchema.parse({ title: "ر" })).toThrow();
  });

  it("rejects an unknown status", () => {
    expect(() => riskCreateSchema.parse({ title: "ریسک تست", status: "FORGOTTEN" })).toThrow();
  });

  it("update schema is partial", () => {
    expect(riskUpdateSchema.parse({ mitigation: "تحقیق بازار" }).title).toBeUndefined();
  });
});

describe("experimentCreateSchema", () => {
  it("accepts a planned experiment without a result", () => {
    const parsed = experimentCreateSchema.parse({ title: "پیش‌فروش به ۱۰ مشتری" });
    expect(parsed.status).toBe("PLANNED");
    expect(parsed.result).toBeUndefined();
  });

  it("accepts an explicit verdict from the user", () => {
    const parsed = experimentCreateSchema.parse({
      title: "پیش‌فروش به ۱۰ مشتری",
      status: "DONE",
      result: "CONFIRMED",
    });
    expect(parsed.result).toBe("CONFIRMED");
  });

  it("rejects AI-invented verdicts outside the enum", () => {
    expect(() =>
      experimentCreateSchema.parse({ title: "آزمایش", result: "SURELY_SUCCESS" })
    ).toThrow();
    expect(() =>
      experimentCreateSchema.parse({ title: "آزمایش", status: "IN_PROGRESS" })
    ).toThrow();
  });

  it("update schema is partial", () => {
    expect(experimentUpdateSchema.parse({ result: "UNCLEAR" }).title).toBeUndefined();
  });
});

describe("decision schemas", () => {
  it("update schema accepts an evaluation with the real outcome", () => {
    const parsed = decisionUpdateSchema.parse({
      status: "EVALUATED",
      actualOutcome: "فروش بعد از دو ماه به ۴ مشتری رسید",
    });
    expect(parsed.status).toBe("EVALUATED");
  });

  it("update schema rejects an unknown kind", () => {
    expect(() => decisionUpdateSchema.parse({ kind: "MOOD" })).toThrow();
  });

  it("requiredDate rejects garbage and accepts ISO", () => {
    expect(() => requiredDate.parse("yesterday-ish")).toThrow();
    expect(requiredDate.parse("2026-01-15T00:00:00.000Z")).toBe("2026-01-15T00:00:00.000Z");
  });
});
