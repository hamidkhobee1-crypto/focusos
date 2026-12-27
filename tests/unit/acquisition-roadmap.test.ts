/**
 * Unit — P1 wave 0.31.0, the acquisition engine's pure cores:
 * the §7.4 acquisition plan (schema, defensive parse, deterministic gaps)
 * and the §7.5 First Customer Roadmap ladder, plus the §7.1 profile gaps
 * the radar reports. No DB, no net — same honesty invariants as production:
 * - parsing never throws; a corrupt row reads as the empty plan;
 * - a step is DONE only when the record that proves it exists;
 * - predictions are structurally absent from the ladder input, so they can
 *   never complete a step;
 * - the next action is always exactly one move.
 */
import { describe, expect, it } from "vitest";
import {
  acquisitionPlanSchema,
  computeAcquisitionPlanGaps,
  countProvidedPlanFields,
  EMPTY_ACQUISITION_PLAN,
  parseAcquisitionPlan,
  serializeAcquisitionPlan,
} from "@/modules/opportunities/acquisition";
import {
  computeFirstCustomerRoadmap,
  type FirstCustomerRoadmapInput,
} from "@/modules/finance/roadmap";
import { computeProfileGaps, type RadarProfileInput } from "@/modules/opportunities/ai-radar";

const fullPlan = {
  targetCustomer: "فروشگاه‌های کوچک اینستاگرامی",
  customerSegment: "فروشندگان تک‌نفره",
  customerProblem: "سفارش‌ها را در دفترچه یاد می‌کنند",
  existingAlternatives: "دفترچه، اکسل",
  uniqueValueProp: "سفارش‌گیر خودکار با فاکتور",
  reasonToPay: "صرفه‌جویی روزانه دو ساعت",
  willingnessToPayNote: "به گفتهٔ خودشان تا ۵۰۰ هزار تومان در ماه",
  discoveryMethod: "دایرکت اینستاگرام",
  acquisitionChannel: "پیام مستقیم + معرفی",
  firstContactStrategy: "ویدیوی ۶۰ ثانیه‌ای دمو",
  salesMessage: "سه روز رایگان، بدون کارت بانکی",
  salesProcess: "دایرکت → دمو → پایلوت → قرارداد",
  acquisitionEffortNote: "حدود دو ساعت برای هر مشتری",
  acquisitionCostNote: "فعلاً صفر — ارگانیک",
  legalPaymentNote: "فقط درگاه داخلی؛ کارت بین‌المللی ندارم",
};

function roadmapInput(overrides: Partial<FirstCustomerRoadmapInput> = {}): FirstCustomerRoadmapInput {
  return {
    plan: { ...EMPTY_ACQUISITION_PLAN },
    customerCount: 0,
    contactedCount: 0,
    customerFeedbackCount: 0,
    activeCustomerCount: 0,
    marketEvidenceCount: 0,
    customerEvidenceCount: 0,
    intentEvidenceCount: 0,
    pilotExperimentCount: 0,
    committedRevenue: 0,
    invoicedRevenue: 0,
    receivedRevenue: 0,
    receivedPaymentCount: 0,
    ...overrides,
  };
}

describe("acquisition plan — schema and defensive parse", () => {
  it("accepts a partial plan and trims values", () => {
    const parsed = acquisitionPlanSchema.parse({ targetCustomer: "  فروشگاه‌ها  " });
    expect(parsed.targetCustomer).toBe("فروشگاه‌ها");
  });

  it("rejects oversized fields", () => {
    expect(() => acquisitionPlanSchema.parse({ salesMessage: "x".repeat(1001) })).toThrow();
  });

  it("null / empty / corrupt JSON read as the empty plan — never throws", () => {
    expect(parseAcquisitionPlan(null)).toEqual(EMPTY_ACQUISITION_PLAN);
    expect(parseAcquisitionPlan("")).toEqual(EMPTY_ACQUISITION_PLAN);
    expect(parseAcquisitionPlan("not json at all")).toEqual(EMPTY_ACQUISITION_PLAN);
    expect(parseAcquisitionPlan("[1,2,3]")).toEqual(EMPTY_ACQUISITION_PLAN);
    expect(parseAcquisitionPlan("42")).toEqual(EMPTY_ACQUISITION_PLAN);
  });

  it("drops non-string values and slices oversized ones", () => {
    const raw = JSON.stringify({
      targetCustomer: "مشتری هدف واقعی",
      customerSegment: 12345,
      salesMessage: "x".repeat(1500),
    });
    const plan = parseAcquisitionPlan(raw);
    expect(plan.targetCustomer).toBe("مشتری هدف واقعی");
    expect(plan.customerSegment).toBe("");
    expect(plan.salesMessage!.length).toBe(1000);
  });

  it("serialize → parse round-trips", () => {
    const parsed = acquisitionPlanSchema.parse(fullPlan);
    expect(parseAcquisitionPlan(serializeAcquisitionPlan(parsed))).toEqual(parsed);
  });

  it("counts only fields with real (non-whitespace) values", () => {
    expect(countProvidedPlanFields(EMPTY_ACQUISITION_PLAN)).toBe(0);
    expect(
      countProvidedPlanFields(parseAcquisitionPlan(JSON.stringify({ targetCustomer: "  ", salesMessage: "پیام" })))
    ).toBe(1);
  });
});

describe("acquisition plan gaps — deterministic §7.4 list", () => {
  it("the empty plan reports the core gaps, core fields first", () => {
    const gaps = computeAcquisitionPlanGaps(EMPTY_ACQUISITION_PLAN);
    expect(gaps.length).toBe(9);
    expect(gaps[0]).toContain("مشتری هدف");
    expect(gaps[1]).toContain("مسئلهٔ مشتری");
    expect(gaps[2]).toContain("کانال جذب");
    expect(gaps[3]).toContain("تماس اول");
    expect(gaps[4]).toContain("پیام فروش");
  });

  it("the full plan reports no gaps", () => {
    expect(computeAcquisitionPlanGaps(parseAcquisitionPlan(JSON.stringify(fullPlan)))).toHaveLength(0);
  });
});

describe("first customer roadmap — the derived §7.5 ladder", () => {
  it("an empty plan with no records: all ten steps NOT_STARTED, next action = define the customer", () => {
    const roadmap = computeFirstCustomerRoadmap(roadmapInput());
    expect(roadmap.total).toBe(10);
    expect(roadmap.doneCount).toBe(0);
    expect(roadmap.steps.every((s) => s.status === "NOT_STARTED")).toBe(true);
    expect(roadmap.nextAction).toContain("مشتری هدف");
  });

  it("a full plan completes exactly the preparation steps (1, 2, 4) — nothing else", () => {
    const roadmap = computeFirstCustomerRoadmap(
      roadmapInput({ plan: parseAcquisitionPlan(JSON.stringify(fullPlan)) })
    );
    const statuses = Object.fromEntries(roadmap.steps.map((s) => [s.key, s.status]));
    expect(statuses["define-customer"]).toBe("DONE");
    expect(statuses["identify-problem"]).toBe("DONE");
    expect(statuses["prepare-offer"]).toBe("DONE");
    // a polished plan is NOT execution: no customers contacted yet
    expect(statuses["find-prospects"]).toBe("IN_PROGRESS"); // discoveryMethod written
    expect(statuses["contact-customers"]).toBe("NOT_STARTED");
    expect(statuses["collect-feedback"]).toBe("NOT_STARTED");
    expect(roadmap.doneCount).toBe(3);
    expect(roadmap.nextAction).toContain("مشتری بالقوه");
  });

  it("a contacted customer with no recorded feedback is IN_PROGRESS — an email is not success", () => {
    const roadmap = computeFirstCustomerRoadmap(
      roadmapInput({
        plan: parseAcquisitionPlan(JSON.stringify(fullPlan)),
        customerCount: 3,
        contactedCount: 1,
      })
    );
    const statuses = Object.fromEntries(roadmap.steps.map((s) => [s.key, s.status]));
    expect(statuses["find-prospects"]).toBe("DONE");
    expect(statuses["contact-customers"]).toBe("DONE");
    expect(statuses["collect-feedback"]).toBe("IN_PROGRESS");
    expect(statuses["validate-willingness"]).toBe("NOT_STARTED");
  });

  it("recorded feedback AND tagged customer evidence both complete the feedback step", () => {
    const byNotes = computeFirstCustomerRoadmap(
      roadmapInput({ customerCount: 1, contactedCount: 1, customerFeedbackCount: 1 })
    );
    expect(byNotes.steps.find((s) => s.key === "collect-feedback")!.status).toBe("DONE");
    const byEvidence = computeFirstCustomerRoadmap(
      roadmapInput({ customerCount: 1, contactedCount: 1, customerEvidenceCount: 1 })
    );
    expect(byEvidence.steps.find((s) => s.key === "collect-feedback")!.status).toBe("DONE");
  });

  // P1-W3 wave 0.32.0 — the structured post-sale feedback loop joins the
  // same honest ladder: a real CustomerFeedback row is a record, so it
  // completes the step with its own basis — but writing a change proposal
  // never touches the «improve the offer» step, which stays objective.
  it("a structured feedback row completes the feedback step; a proposal never claims improvement", () => {
    const byFeedback = computeFirstCustomerRoadmap(
      roadmapInput({ customerCount: 1, contactedCount: 1, structuredFeedbackCount: 1 })
    );
    const step = byFeedback.steps.find((s) => s.key === "collect-feedback")!;
    expect(step.status).toBe("DONE");
    expect(step.basis).toContain("بازخورد ساختاریافته");
    expect(step.missing).toBeNull();
    // the loop feeds recording, not improvement — the objective gate stands
    expect(byFeedback.steps.find((s) => s.key === "improve-offer")!.status).toBe("NOT_STARTED");
  });

  it("absent structuredFeedbackCount reads as zero — additive input, no caller breaks", () => {
    const before = computeFirstCustomerRoadmap(
      roadmapInput({ customerCount: 1, contactedCount: 1, customerFeedbackCount: 0 })
    );
    expect(before.steps.find((s) => s.key === "collect-feedback")!.status).toBe("IN_PROGRESS");
  });

  it("removing every feedback source honestly moves the step back", () => {
    const had = computeFirstCustomerRoadmap(
      roadmapInput({ customerCount: 1, contactedCount: 1, customerFeedbackCount: 1, structuredFeedbackCount: 2 })
    );
    expect(had.steps.find((s) => s.key === "collect-feedback")!.status).toBe("DONE");
    const lost = computeFirstCustomerRoadmap(
      roadmapInput({ customerCount: 1, contactedCount: 1, structuredFeedbackCount: 0 })
    );
    expect(lost.steps.find((s) => s.key === "collect-feedback")!.status).toBe("IN_PROGRESS");
  });

  it("tagged commercial intent (INTENT) completes willingness-to-pay", () => {
    const roadmap = computeFirstCustomerRoadmap(roadmapInput({ intentEvidenceCount: 1 }));
    expect(roadmap.steps.find((s) => s.key === "validate-willingness")!.status).toBe("DONE");
    expect(roadmap.steps.find((s) => s.key === "offer-pilot")!.status).toBe("IN_PROGRESS");
  });

  it("committed money completes pilot-offering and result-recording, but NOT improvement", () => {
    const roadmap = computeFirstCustomerRoadmap(roadmapInput({ committedRevenue: 2_000_000 }));
    const statuses = Object.fromEntries(roadmap.steps.map((s) => [s.key, s.status]));
    expect(statuses["offer-pilot"]).toBe("DONE");
    expect(statuses["record-result"]).toBe("DONE");
    // one commitment is not yet a repeat signal
    expect(statuses["improve-offer"]).toBe("NOT_STARTED");
  });

  it("one received payment starts improvement; a second payment (repeat) completes the full ladder", () => {
    const progressed = roadmapInput({
      plan: parseAcquisitionPlan(JSON.stringify(fullPlan)),
      customerCount: 1,
      contactedCount: 1,
      customerFeedbackCount: 1,
      intentEvidenceCount: 1,
      receivedRevenue: 1_000_000,
      receivedPaymentCount: 1,
    });
    const one = computeFirstCustomerRoadmap(progressed);
    expect(one.steps.find((s) => s.key === "improve-offer")!.status).toBe("IN_PROGRESS");
    // pilot step still IN_PROGRESS (no experiment, no commitment) — honest 8
    expect(one.doneCount).toBe(8);
    const two = computeFirstCustomerRoadmap({
      ...progressed,
      pilotExperimentCount: 1,
      receivedRevenue: 2_000_000,
      receivedPaymentCount: 2,
    });
    expect(two.steps.find((s) => s.key === "improve-offer")!.status).toBe("DONE");
    expect(two.doneCount).toBe(10);
    expect(two.nextAction).toBeNull();
  });

  it("a retained (ACTIVE) customer also completes improvement — retention is evidence", () => {
    const roadmap = computeFirstCustomerRoadmap(
      roadmapInput({ receivedRevenue: 500_000, receivedPaymentCount: 1, activeCustomerCount: 1 })
    );
    expect(roadmap.steps.find((s) => s.key === "improve-offer")!.status).toBe("DONE");
  });

  it("the summary sentence reports the real done count", () => {
    const roadmap = computeFirstCustomerRoadmap(
      roadmapInput({ plan: parseAcquisitionPlan(JSON.stringify(fullPlan)) })
    );
    expect(roadmap.summary).toContain("3 از 10");
  });
});

describe("profile gaps — the §7.1 material fields", () => {
  const completeProfile: RadarProfileInput = {
    skills: '["طراحی"]',
    weeklyFreeHours: 10,
    budgetCap: 5_000_000,
    currency: "TOMAN",
    devices: "لپ‌تاپ",
    experienceLevel: "INTERMEDIATE",
    automationLevel: "LOW",
    constraints: "شاغل",
    projectPreferences: "آنلاین",
    shortTermGoals: "اولین مشتری",
    longTermGoals: "درآمد پایدار",
    languages: "فارسی",
    marketRegion: "ایران",
    paymentConstraints: "درگاه داخلی",
    availableResources: "لایسنس",
  };

  it("a missing profile is one explicit gap, not silent guessing", () => {
    const gaps = computeProfileGaps(null);
    expect(gaps).toHaveLength(1);
    expect(gaps[0]).toContain("پروفایل");
  });

  it("the default profile reports the six material gaps", () => {
    const gaps = computeProfileGaps({ ...completeProfile, weeklyFreeHours: 0, budgetCap: 0, skills: "[]", constraints: "", marketRegion: "", paymentConstraints: "" });
    expect(gaps).toHaveLength(6);
    expect(gaps.some((g) => g.includes("ساعت‌های آزاد"))).toBe(true);
    expect(gaps.some((g) => g.includes("بودجه"))).toBe(true);
    expect(gaps.some((g) => g.includes("مهارت"))).toBe(true);
    expect(gaps.some((g) => g.includes("بازهٔ بازار"))).toBe(true);
    expect(gaps.some((g) => g.includes("دریافت پول"))).toBe(true);
  });

  it("a complete profile reports nothing", () => {
    expect(computeProfileGaps(completeProfile)).toHaveLength(0);
  });
});
