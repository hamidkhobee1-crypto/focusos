/**
 * The First Customer Roadmap (P1 wave 0.31.0 — master-upgrade §7.5).
 *
 * A practical 10-step sequence from "a defined target customer" to "an
 * offer improved by evidence", DERIVED — never stored, never AI-invented —
 * from exactly two sources:
 *   1. the opportunity's user-written acquisition plan (§7.4 fields), and
 *   2. real ledger rows (customers, evidence revenue signals, transactions).
 *
 * The invariants that make this honest:
 * - Deterministic and server-side: the same rows always produce the same
 *   ladder; nothing here is model-generated.
 * - A step is DONE only when a record that proves it really exists — a
 *   written plan field for the preparation steps, an attributed customer
 *   row for the contact steps, a tagged evidence or a ledger row for the
 *   money steps. Predictions (ESTIMATED/POTENTIAL) never complete a step.
 * - "Do not declare customer acquisition successful merely because an email
 *   was sent or a website was published": a contacted customer with no
 *   recorded feedback is IN_PROGRESS, not DONE; a plan with no contacted
 *   customer stays NOT_STARTED regardless of how polished the text is.
 * - Each step carries its own `missing` — the concrete next action — and
 *   the roadmap's `nextAction` is simply the first unfinished step's
 *   action, so the user always has exactly one meaningful next move.
 */

import type { AcquisitionPlan } from "@/modules/opportunities/acquisition";
import { countProvidedPlanFields } from "@/modules/opportunities/acquisition";

export type RoadmapStepStatus = "DONE" | "IN_PROGRESS" | "NOT_STARTED";

export interface RoadmapStep {
  key: string;
  title: string;
  status: RoadmapStepStatus;
  /** Why this status holds — what record proves it, or what is absent. */
  basis: string;
  /** The concrete next action when the step is not DONE. */
  missing: string | null;
}

export interface FirstCustomerRoadmap {
  steps: RoadmapStep[];
  doneCount: number;
  total: number;
  /** One-line progress sentence for the UI. */
  summary: string;
  /** The first unfinished step's action — the next meaningful move. */
  nextAction: string | null;
  /** How many §7.4 plan fields the user has filled (of 15). */
  planFieldsProvided: number;
}

export interface FirstCustomerRoadmapInput {
  plan: AcquisitionPlan;
  /** Customer rows attributed to this opportunity. */
  customerCount: number;
  /** Of those, rows with firstContactAt recorded. */
  contactedCount: number;
  /** Of those, rows the user wrote notes on (feedback recorded). */
  customerFeedbackCount: number;
  /** Of those, rows with status=ACTIVE (a live, retained customer). */
  activeCustomerCount: number;
  /** Evidence rows the user tagged revenueSignal=MARKET / CUSTOMER / INTENT. */
  marketEvidenceCount: number;
  customerEvidenceCount: number;
  intentEvidenceCount: number;
  /** Structured post-sale feedback rows (P1-W3 0.32.0) recorded on the
   *  opportunity's customers. Optional for additive evolution — absent = 0. */
  structuredFeedbackCount?: number;
  /** Experiments attributed to this opportunity, beyond PLANNED. */
  pilotExperimentCount: number;
  /** Ledger sums (INCOME rows attributed to this opportunity). */
  committedRevenue: number; // kind=COMMITTED
  invoicedRevenue: number; // kind=INVOICED
  receivedRevenue: number; // kind=ACTUAL, status=COMPLETED
  /** Number of received (ACTUAL COMPLETED) income rows — repeat signal. */
  receivedPaymentCount: number;
}

const has = (value: string | undefined): boolean => (value ?? "").trim().length > 0;

export function computeFirstCustomerRoadmap(input: FirstCustomerRoadmapInput): FirstCustomerRoadmap {
  const plan = input.plan;
  const steps: RoadmapStep[] = [];

  // 1 — define the target customer
  const targetDefined = has(plan.targetCustomer);
  const segmentDefined = has(plan.customerSegment);
  steps.push({
    key: "define-customer",
    title: "مشتری هدف را تعریف کن",
    status: targetDefined && segmentDefined ? "DONE" : targetDefined || segmentDefined ? "IN_PROGRESS" : "NOT_STARTED",
    basis:
      targetDefined && segmentDefined
        ? "مشتری هدف و سگمنت در برنامهٔ جذب نوشته شده است."
        : "نوشته‌شده در برنامهٔ جذب (فیلد مشتری هدف / سگمنت).",
    missing: targetDefined && segmentDefined ? null : "مشتری هدف و سگمنت را در برنامهٔ جذب بنویسید — چه کسی دقیقاً؟",
  });

  // 2 — identify the customer's problem
  const problemDefined = has(plan.customerProblem);
  const alternativesDefined = has(plan.existingAlternatives);
  steps.push({
    key: "identify-problem",
    title: "مسئلهٔ مشتری و جایگزین‌ها را مشخص کن",
    status: problemDefined && alternativesDefined ? "DONE" : problemDefined ? "IN_PROGRESS" : "NOT_STARTED",
    basis: problemDefined && alternativesDefined
      ? "مسئلهٔ مشتری و راه‌حل‌های موجود نوشته شده‌اند."
      : "نوشته‌شده در برنامهٔ جذب (مسئلهٔ مشتری / راه‌حل‌های موجود).",
    missing: problemDefined && alternativesDefined ? null : "مسئلهٔ مشتری و راه‌حل‌هایی که امروز استفاده می‌شوند را بنویسید.",
  });

  // 3 — find relevant potential customers
  steps.push({
    key: "find-prospects",
    title: "مشتریان بالقوه را پیدا کن",
    status: input.customerCount > 0 ? "DONE" : has(plan.discoveryMethod) ? "IN_PROGRESS" : "NOT_STARTED",
    basis:
      input.customerCount > 0
        ? `${input.customerCount} مشتری در دفتر مشتریان به این فرصت منتسب است.`
        : "ردیف مشتری منتسب‌شده به این فرصت در دفتر.",
    missing: input.customerCount > 0 ? null : "روش یافتن مشتری را بنویسید و اولین مشتری بالقوه را در دفتر مشتریان ثبت کنید.",
  });

  // 4 — prepare a specific offer
  const offerPrepared = has(plan.salesMessage) && has(plan.uniqueValueProp);
  const offerStarted = has(plan.salesMessage) || has(plan.uniqueValueProp) || has(plan.reasonToPay);
  steps.push({
    key: "prepare-offer",
    title: "پیشنهاد مشخص را آماده کن",
    status: offerPrepared ? "DONE" : offerStarted ? "IN_PROGRESS" : "NOT_STARTED",
    basis: offerPrepared
      ? "پیام فروش و ارزش منحصربه‌فرد نوشته شده‌اند."
      : "نوشته‌شده در برنامهٔ جذب (پیام فروش / ارزش منحصربه‌فرد).",
    missing: offerPrepared ? null : "پیام فروش مشخص و ارزش منحصربه‌فرد را بنویسید — دقیقاً چه پیشنهاد می‌دهید؟",
  });

  // 5 — contact potential customers
  steps.push({
    key: "contact-customers",
    title: "با مشتریان بالقوه تماس بگیر",
    status: input.contactedCount > 0 ? "DONE" : input.customerCount > 0 ? "IN_PROGRESS" : "NOT_STARTED",
    basis:
      input.contactedCount > 0
        ? `${input.contactedCount} مشتری با تاریخ تماس اول ثبت شده است.`
        : "تاریخ تماس اول (firstContactAt) در ردیف مشتری.",
    missing: input.contactedCount > 0 ? null : "اولین تماس را بگیرید و تاریخ تماس را در ردیف مشتری ثبت کنید.",
  });

  // 6 — collect feedback
  const structuredFeedbackCount = input.structuredFeedbackCount ?? 0;
  const feedbackRecorded =
    input.customerFeedbackCount > 0 ||
    input.customerEvidenceCount > 0 ||
    structuredFeedbackCount > 0;
  steps.push({
    key: "collect-feedback",
    title: "بازخورد را ثبت کن",
    status: feedbackRecorded ? "DONE" : input.contactedCount > 0 ? "IN_PROGRESS" : "NOT_STARTED",
    basis:
      structuredFeedbackCount > 0
        ? `${structuredFeedbackCount} بازخورد ساختاریافتهٔ پس از فروش در دفتر مشتریان ثبت شده است.`
        : input.customerFeedbackCount > 0
          ? `${input.customerFeedbackCount} مشتری یادداشت بازخورد دارد.`
          : input.customerEvidenceCount > 0
            ? `${input.customerEvidenceCount} شواهد مشتری (revenueSignal=CUSTOMER) ثبت شده است.`
            : "یادداشت بازخورد در ردیف مشتری، شواهد مشتری، یا بازخورد ساختاریافتهٔ پس از فروش.",
    missing: feedbackRecorded
      ? null
      : "بازخورد هر تماس را در یادداشت مشتری، شواهد (revenueSignal=CUSTOMER) یا حلقهٔ بازخورد ساختاریافتهٔ دفتر مشتریان ثبت کنید.",
  });

  // 7 — validate willingness to pay
  steps.push({
    key: "validate-willingness",
    title: "تمایل به پرداخت را راستی‌آزمایی کن",
    status: input.intentEvidenceCount > 0 ? "DONE" : steps[5].status === "DONE" ? "IN_PROGRESS" : "NOT_STARTED",
    basis: input.intentEvidenceCount > 0
      ? `${input.intentEvidenceCount} قصد تجاری ثبت‌شده (revenueSignal=INTENT).`
      : "قصد تجاری کتبی (استعلام قیمت، بحث پایلوت) با revenueSignal=INTENT.",
    missing: input.intentEvidenceCount > 0
      ? null
      : "استعلام قیمت یا بحث خرید جدی را به‌عنوان شواهد با revenueSignal=INTENT ثبت کنید.",
  });

  // 8 — offer a pilot or paid trial
  steps.push({
    key: "offer-pilot",
    title: "پایلوت یا پرداخت آزمایشی پیشنهاد بده",
    status:
      input.pilotExperimentCount > 0 || input.committedRevenue > 0 || input.invoicedRevenue > 0
        ? "DONE"
        : input.intentEvidenceCount > 0
          ? "IN_PROGRESS"
          : "NOT_STARTED",
    basis: input.pilotExperimentCount > 0
      ? `${input.pilotExperimentCount} آزمایش بالاتر از «برنامه‌ریزی‌شده» به این فرصت منتسب است.`
      : input.committedRevenue > 0 || input.invoicedRevenue > 0
        ? "تعهد مالی (COMMITTED/INVOICED) در دفتر ثبت شده است."
        : "آزمایش پایلوت منتسب یا تعهد مالی در دفتر.",
    missing: input.pilotExperimentCount > 0 || input.committedRevenue > 0 || input.invoicedRevenue > 0
      ? null
      : "یک آزمایش پایلوت مشخص تعریف کنید و به این فرصت منتسبش کنید.",
  });

  // 9 — record the result
  steps.push({
    key: "record-result",
    title: "نتیجه را در دفتر ثبت کن",
    status:
      input.receivedRevenue > 0 || input.committedRevenue > 0 || input.invoicedRevenue > 0
        ? "DONE"
        : steps[7].status === "DONE"
          ? "IN_PROGRESS"
          : "NOT_STARTED",
    basis:
      input.receivedRevenue > 0
        ? "پرداخت واقعی (ACTUAL COMPLETED) در دفتر ثبت شده است."
        : input.committedRevenue > 0 || input.invoicedRevenue > 0
          ? "تعهد مالی در دفتر ثبت شده است."
          : "ردیف مالی منتسب به این فرصت در دفتر.",
    missing:
      input.receivedRevenue > 0 || input.committedRevenue > 0 || input.invoicedRevenue > 0
        ? null
        : "نتیجهٔ مذاکره (قرارداد، فاکتور یا پرداخت) را به‌عنوان تراکنش منتسب ثبت کنید.",
  });

  // 10 — improve the offer based on evidence
  steps.push({
    key: "improve-offer",
    title: "پیشنهاد را بر پایهٔ شواهد بهبود بده",
    status:
      input.receivedPaymentCount >= 2 || input.activeCustomerCount > 0
        ? "DONE"
        : input.receivedRevenue > 0 || input.marketEvidenceCount > 0
          ? "IN_PROGRESS"
          : "NOT_STARTED",
    basis:
      input.receivedPaymentCount >= 2
        ? `${input.receivedPaymentCount} پرداخت واقعی ثبت شده است — نشانهٔ تکرار.`
        : input.activeCustomerCount > 0
          ? `${input.activeCustomerCount} مشتری با وضعیت ACTIVE — مشتری ماندگار.`
          : "پرداخت دوم یا مشتری ماندگار (ACTIVE) در دفتر.",
    missing: input.receivedPaymentCount >= 2 || input.activeCustomerCount > 0
      ? null
      : "پس از اولین فروش، پیشنهاد را با بازخورد اصلاح و نشانهٔ تکرار (پرداخت دوم یا مشتری ماندگار) را ثبت کنید.",
  });

  const doneCount = steps.filter((s) => s.status === "DONE").length;
  const nextStep = steps.find((s) => s.status !== "DONE");

  return {
    steps,
    doneCount,
    total: steps.length,
    summary: `${doneCount} از ${steps.length} گام نقشهٔ راه با رکورد واقعی تکمیل شده است.`,
    nextAction: nextStep?.missing ?? null,
    planFieldsProvided: countProvidedPlanFields(plan),
  };
}
