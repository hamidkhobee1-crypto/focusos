/**
 * The Customer Acquisition Engine plan (P1 wave 0.31.0 — master-upgrade §7.4).
 *
 * The plan is the concrete answer to "whom do I approach and what exactly do
 * I offer?" — stored user-owned free text on Opportunity.acquisitionPlan as
 * one JSON document. The invariants that make this honest:
 *
 * - Every field is OPTIONAL and user-entered. Nothing here is AI-filled on
 *   the sly; an absent field is an explicit gap (computeAcquisitionPlanGaps),
 *   shown to the user verbatim — never guessed around.
 * - Parsing never throws: a corrupt or legacy row reads as an empty plan
 *   (which then honestly reports its gaps) instead of breaking the page.
 * - No numbers are invented: willingness-to-pay and acquisition cost are
 *   free-text notes the user writes; the engine never fabricates figures.
 */

import { z } from "zod";

/** One acquisition-plan field: key, Persian label, input cap. */
export interface AcquisitionPlanFieldMeta {
  key: AcquisitionPlanKey;
  label: string;
  hint: string;
  max: number;
}

export const acquisitionPlanSchema = z.object({
  targetCustomer: z.string().trim().max(300).optional(),
  customerSegment: z.string().trim().max(300).optional(),
  customerProblem: z.string().trim().max(600).optional(),
  existingAlternatives: z.string().trim().max(600).optional(),
  uniqueValueProp: z.string().trim().max(600).optional(),
  reasonToPay: z.string().trim().max(600).optional(),
  willingnessToPayNote: z.string().trim().max(300).optional(),
  discoveryMethod: z.string().trim().max(300).optional(),
  acquisitionChannel: z.string().trim().max(300).optional(),
  firstContactStrategy: z.string().trim().max(600).optional(),
  salesMessage: z.string().trim().max(1000).optional(),
  salesProcess: z.string().trim().max(600).optional(),
  acquisitionEffortNote: z.string().trim().max(300).optional(),
  acquisitionCostNote: z.string().trim().max(300).optional(),
  legalPaymentNote: z.string().trim().max(600).optional(),
});

export type AcquisitionPlan = z.infer<typeof acquisitionPlanSchema>;
export type AcquisitionPlanKey = keyof AcquisitionPlan;

/** The empty plan — every field honestly absent. */
export const EMPTY_ACQUISITION_PLAN: AcquisitionPlan = {
  targetCustomer: "",
  customerSegment: "",
  customerProblem: "",
  existingAlternatives: "",
  uniqueValueProp: "",
  reasonToPay: "",
  willingnessToPayNote: "",
  discoveryMethod: "",
  acquisitionChannel: "",
  firstContactStrategy: "",
  salesMessage: "",
  salesProcess: "",
  acquisitionEffortNote: "",
  acquisitionCostNote: "",
  legalPaymentNote: "",
};

/** Field metadata in §7.4 order — drives the editor UI and the gap list. */
export const ACQUISITION_PLAN_FIELDS: AcquisitionPlanFieldMeta[] = [
  { key: "targetCustomer", label: "مشتری هدف", hint: "چه کسی دقیقاً؟ (نقش، صنعت، اندازه)", max: 300 },
  { key: "customerSegment", label: "سگمنت مشتری", hint: "گروه مشخص از مشتریان هدف", max: 300 },
  { key: "customerProblem", label: "مسئلهٔ مشتری", hint: "چه دردی را حل می‌کنید؟", max: 600 },
  { key: "existingAlternatives", label: "راه‌حل‌های موجود", hint: "الان چه جایگزین‌هایی استفاده می‌شود؟", max: 600 },
  { key: "uniqueValueProp", label: "ارزش منحصربه‌فرد", hint: "چرا شما و نه جایگزین‌ها؟", max: 600 },
  { key: "reasonToPay", label: "دلیل پرداخت", hint: "مشتری چرا حاضر است پول بدهد؟", max: 600 },
  { key: "willingnessToPayNote", label: "برآورد تمایل به پرداخت", hint: "یادداشت متنی — هیچ عدد جعلی‌ای ساخته نمی‌شود", max: 300 },
  { key: "discoveryMethod", label: "روش یافتن مشتری", hint: "مشتریان بالقوه را از کجا پیدا می‌کنید؟", max: 300 },
  { key: "acquisitionChannel", label: "کانال جذب", hint: "از کدام کانال به آن‌ها می‌رسید؟", max: 300 },
  { key: "firstContactStrategy", label: "استراتژی تماس اول", hint: "اولین تماس چگونه و با چه چیزی؟", max: 600 },
  { key: "salesMessage", label: "پیام فروش", hint: "متن مشخصی که می‌گویید/می‌فرستید", max: 1000 },
  { key: "salesProcess", label: "فرایند فروش", hint: "از تماس تا قرارداد چند قدم؟", max: 600 },
  { key: "acquisitionEffortNote", label: "برآورد تلاش جذب", hint: "چقدر زمان/انرژی برای هر مشتری؟", max: 300 },
  { key: "acquisitionCostNote", label: "برآورد هزینهٔ جذب", hint: "هزینهٔ واقعی هر مشتری — متن آزاد", max: 300 },
  { key: "legalPaymentNote", label: "محدودیت حقوقی/پرداخت", hint: "موانع قانونی یا پرداخت‌ها", max: 600 },
];

/**
 * Parse the stored JSON text defensively: corrupt/legacy rows read as the
 * empty plan (gaps then report themselves) — a bad row never breaks a page.
 * Non-string or oversized values are dropped, never trusted.
 */
export function parseAcquisitionPlan(raw: string | null | undefined): AcquisitionPlan {
  const plan: AcquisitionPlan = { ...EMPTY_ACQUISITION_PLAN };
  if (!raw || !raw.trim()) return plan;
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return plan;
  }
  if (typeof data !== "object" || data === null || Array.isArray(data)) return plan;
  const caps = new Map(ACQUISITION_PLAN_FIELDS.map((f) => [f.key, f.max]));
  for (const field of ACQUISITION_PLAN_FIELDS) {
    const value = (data as Record<string, unknown>)[field.key];
    if (typeof value === "string") {
      const max = caps.get(field.key) ?? 600;
      (plan[field.key] as string) = value.slice(0, max);
    }
  }
  return plan;
}

export function serializeAcquisitionPlan(plan: AcquisitionPlan): string {
  return JSON.stringify(plan);
}

/** How many fields carry a real value (whitespace-only = absent). */
export function countProvidedPlanFields(plan: AcquisitionPlan): number {
  return ACQUISITION_PLAN_FIELDS.filter((f) => (plan[f.key] ?? "").trim().length > 0).length;
}

/**
 * The deterministic §7.4 gap list — the fields without which the user does
 * NOT yet know "whom to approach and what to offer". The five core fields
 * come first (without them the plan is not actionable at all); the rest are
 * advisory. Rendered verbatim, never invented by a model.
 */
export function computeAcquisitionPlanGaps(plan: AcquisitionPlan): string[] {
  const gaps: string[] = [];
  const has = (key: AcquisitionPlanKey): boolean => (plan[key] ?? "").trim().length > 0;

  if (!has("targetCustomer"))
    gaps.push("مشتری هدف مشخص نشده است — دقیقاً بگویید چه کسی، با چه نقشی.");
  if (!has("customerProblem"))
    gaps.push("مسئلهٔ مشتری نوشته نشده است — بدون آن پیام فروش نمی‌تواند مشخص باشد.");
  if (!has("acquisitionChannel"))
    gaps.push("کانال جذب انتخاب نشده است — از کدام کانال به مشتری می‌رسید؟");
  if (!has("firstContactStrategy"))
    gaps.push("استراتژی تماس اول نوشته نشده است — اولین تماس چه شکلی است؟");
  if (!has("salesMessage"))
    gaps.push("پیام فروش نوشته نشده است — متن مشخصی که می‌گویید یا می‌فرستید.");
  if (!has("uniqueValueProp"))
    gaps.push("ارزش منحصربه‌فرد نوشته نشده است — چرا شما و نه راه‌حل‌های موجود؟");
  if (!has("discoveryMethod"))
    gaps.push("روش یافتن مشتریان بالقوه ثبت نشده است.");
  if (!has("salesProcess"))
    gaps.push("فرایند فروش (از تماس تا قرارداد) ثبت نشده است.");
  if (!has("legalPaymentNote"))
    gaps.push("محدودیت حقوقی/پرداخت بررسی نشده است — حتی «محدودیتی ندارم» هم یک پاسخ است.");
  return gaps;
}
