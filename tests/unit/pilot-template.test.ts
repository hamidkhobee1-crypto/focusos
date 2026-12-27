/**
 * Unit tests — the pilot experiment template (P1-W4, wave 0.33.0).
 *
 * The template is advice, not data: deterministic, sourced from the user's
 * own §7.4 plan, and honestly empty when the plan is empty — it must never
 * fabricate a plausible-sounding hypothesis from nothing.
 */
import { describe, expect, it } from "vitest";
import { buildPilotTemplate, PILOT_METRIC_HINT } from "@/modules/finance/pilot-template";
import { EMPTY_ACQUISITION_PLAN } from "@/modules/opportunities/acquisition";

describe("buildPilotTemplate — قالب آزمایش پایلوت", () => {
  it("is deterministic: the same inputs always produce the same draft", () => {
    const plan = { ...EMPTY_ACQUISITION_PLAN, targetCustomer: "فریلنسرها", salesMessage: "فوکوس‌او‌اس را یک ماه رایگان امتحان کن" };
    const a = buildPilotTemplate("عضویت ماهانه", plan);
    const b = buildPilotTemplate("عضویت ماهانه", plan);
    expect(a).toEqual(b);
    expect(a).toEqual(buildPilotTemplate("عضویت ماهانه", { ...plan }));
  });

  it("an empty plan stays honestly empty — no invented hypothesis", () => {
    const t = buildPilotTemplate("", EMPTY_ACQUISITION_PLAN);
    expect(t.title).toBe("پایلوت اعتبارسنجی پیشنهاد");
    expect(t.hypothesis).toBe("");
    expect(t.metricTarget).toBe("");
    expect(t.costNotes).toBe("");
    // method still carries honest guidance, not a fabricated channel name
    expect(t.method).toContain("برنامهٔ جذب");
    expect(t.method).not.toContain("«");
  });

  it("quotes the user's own plan words in the hypothesis, never invents new ones", () => {
    const t = buildPilotTemplate("دورهنگ محتوا", {
      ...EMPTY_ACQUISITION_PLAN,
      targetCustomer: "صاحبان کسب‌وکارهای کوچک",
      customerProblem: "ناتوانی در برنامه‌ریزی محتوای هفتگی",
      uniqueValueProp: "برنامهٔ محتوای شخصی‌سازی‌شده در ۲۴ ساعت",
    });
    expect(t.title).toBe("پایلوت: دورهنگ محتوا");
    expect(t.hypothesis).toContain("صاحبان کسب‌وکارهای کوچک");
    expect(t.hypothesis).toContain("برنامهٔ محتوای شخصی‌سازی‌شده در ۲۴ ساعت");
    expect(t.hypothesis).toContain("ناتوانی در برنامه‌ریزی محتوای هفتگی");
    expect(t.hypothesis).toContain("پیش از ثبت ویرایش کن");
  });

  it("falls back to segment and value-prop when target-customer/sales-message are absent", () => {
    const t = buildPilotTemplate("X", {
      ...EMPTY_ACQUISITION_PLAN,
      customerSegment: "دانشجویان",
      salesMessage: "پیام تست",
    });
    expect(t.hypothesis).toContain("دانشجویان");
    expect(t.hypothesis).toContain("پیام تست");
  });

  it("method cites discovery and channel plan fields when present", () => {
    const t = buildPilotTemplate("X", {
      ...EMPTY_ACQUISITION_PLAN,
      discoveryMethod: "گروه‌های تلگرامی",
      acquisitionChannel: "لینکدین",
      firstContactStrategy: "اول کمک، بعد معرفی",
      salesMessage: "پیام فروش آزمایشی",
    });
    expect(t.method).toContain("گروه‌های تلگرامی");
    expect(t.method).toContain("لینکدین");
    expect(t.method).toContain("اول کمک، بعد معرفی");
    expect(t.method).toContain("پیام فروش آزمایشی");
    expect(t.method).toContain("دفتر مشتریان");
  });

  it("costNotes is the user's own note or nothing — never a fabricated budget", () => {
    const withCost = buildPilotTemplate("X", { ...EMPTY_ACQUISITION_PLAN, acquisitionCostNote: "هزینهٔ تبلیغات: ۵ میلیون" });
    expect(withCost.costNotes).toBe("هزینهٔ تبلیغات: ۵ میلیون");
    const withoutCost = buildPilotTemplate("X", EMPTY_ACQUISITION_PLAN);
    expect(withoutCost.costNotes).toBe("");
  });

  it("the metric target is never prefilled — the fixed hint stays advice", () => {
    const t = buildPilotTemplate("X", {
      ...EMPTY_ACQUISITION_PLAN,
      targetCustomer: "هرکس",
      salesMessage: "هرچه",
      customerProblem: "هرچیز",
    });
    expect(t.metricTarget).toBe("");
    expect(PILOT_METRIC_HINT).toContain("عدد واقعی را خودت تعیین کن");
  });
});
