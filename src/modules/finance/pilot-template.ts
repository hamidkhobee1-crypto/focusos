/**
 * The pilot experiment template (P1-W4, wave 0.33.0 — master-upgrade §7.5).
 *
 * The honest answer to the roadmap's «offer-pilot» step gap that the 0.31.0
 * and 0.32.0 boundaries both deferred: the ladder always said «یک آزمایش
 * پایلوت مشخص تعریف کنید و به این فرصت منتسبش کنید» but the desk never gave
 * the step its own door — the user had to walk to /ideas?tab=experiments and
 * hand-write everything. This module builds that door, with the same invariants
 * as the roadmap itself:
 *
 * - Deterministic and pure: the same opportunity title + §7.4 plan always
 *   produce the same template. No randomness, no AI, no storage — the output
 *   is a starting DRAFT the user edits before anything is recorded.
 * - Sourced, never invented: every filled line quotes the user's own plan
 *   text (or names the plan field it came from). A field the user never wrote
 *   stays an explicit absence — never a plausible-sounding fabrication.
 * - Advice, not data (same rule as the launch presets): the template is a
 *   suggestion rendered in a form; the POST only happens when the user
 *   submits, and the created row is PLANNED unless the user explicitly
 *   declares RUNNING — because a PLANNED pilot never completes the roadmap's
 *   offer-pilot step, and this template must not become a backdoor.
 */

import type { AcquisitionPlan } from "@/modules/opportunities/acquisition";

export interface PilotTemplate {
  title: string;
  hypothesis: string;
  method: string;
  metricTarget: string;
  costNotes: string;
}

const has = (value: string | undefined): boolean => (value ?? "").trim().length > 0;
const trim = (value: string | undefined): string => (value ?? "").trim();

/** Fixed advice (never data): the metric cannot be invented for the user. */
export const PILOT_METRIC_HINT =
  "مثلاً: ۳ پاسخ مثبت از ۱۰ تماس تا پایان هفته — عدد واقعی را خودت تعیین کن.";

/**
 * Compose the pilot draft from the §7.4 acquisition plan. Every clause names
 * or quotes its source; absent plan fields leave the clause out entirely.
 */
export function buildPilotTemplate(opportunityTitle: string, plan: AcquisitionPlan): PilotTemplate {
  const titleBase = trim(opportunityTitle);
  const title = titleBase ? `پایلوت: ${titleBase}` : "پایلوت اعتبارسنجی پیشنهاد";

  // Hypothesis — only from the user's own written plan words.
  const audience = has(plan.targetCustomer) ? trim(plan.targetCustomer) : has(plan.customerSegment) ? trim(plan.customerSegment) : "";
  const offer = has(plan.salesMessage) ? trim(plan.salesMessage) : has(plan.uniqueValueProp) ? trim(plan.uniqueValueProp) : "";
  const problem = has(plan.customerProblem) ? trim(plan.customerProblem) : "";
  const hypothesisParts: string[] = [];
  if (audience) {
    hypothesisParts.push(
      offer
        ? `اگر «${offer}» را به «${audience}» ارائه کنیم`
        : `اگر پیشنهاد فعلی را به «${audience}» ارائه کنیم`
    );
  } else if (offer) {
    hypothesisParts.push(`اگر «${offer}» را ارائه کنیم`);
  }
  if (problem) hypothesisParts.push(`مسئلهٔ «${problem}» برایشان جدی است`);
  const hypothesis =
    hypothesisParts.length > 0
      ? `فرض آزمایش — ${hypothesisParts.join(" و ")}: حداقل یک پایلوت واقعی می‌پذیرند. (پیش‌نویس از برنامهٔ جذب — پیش از ثبت ویرایش کن.)`
      : "";

  // Method — from discovery/channel/first-contact/sales-message plan fields.
  const discovery = has(plan.discoveryMethod) ? trim(plan.discoveryMethod) : "";
  const channel = has(plan.acquisitionChannel) ? trim(plan.acquisitionChannel) : "";
  const firstContact = has(plan.firstContactStrategy) ? trim(plan.firstContactStrategy) : "";
  const salesMessage = has(plan.salesMessage) ? trim(plan.salesMessage) : "";
  const methodParts: string[] = [];
  if (discovery || channel) {
    methodParts.push(`مشتریان بالقوه را از ${[discovery, channel].filter(Boolean).map((x) => `«${x}»`).join(" در ")} پیدا کن`);
  } else {
    methodParts.push("مشتریان بالقوه را از روشی که در برنامهٔ جذب نوشته‌ای پیدا کن");
  }
  if (firstContact) methodParts.push(`اولین تماس: ${firstContact}`);
  if (salesMessage) methodParts.push(`پیام اولیه از برنامهٔ جذب: «${salesMessage}»`);
  methodParts.push("نتیجهٔ هر تماس و بازخورد را همان لحظه در دفتر مشتریان و حلقهٔ بازخورد ثبت کن");
  const method = methodParts.join("؛ ") + ".";

  // Cost — the user's own note only; an absent note stays an empty field.
  const costNotes = has(plan.acquisitionCostNote) ? trim(plan.acquisitionCostNote) : "";

  return { title, hypothesis, method, metricTarget: "", costNotes };
}
