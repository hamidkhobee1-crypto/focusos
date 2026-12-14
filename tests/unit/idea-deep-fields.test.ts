/**
 * Wave #57 unit tests — the deep idea registration profile:
 * revenuePaths / features / competitors across the whole honesty chain:
 * schema contract → AI normalization (caps, script hygiene, no invented
 * citations) → provenance tracking → merge union → score-suggestion prompt
 * rendering. The user asked for MORE parameters on new-idea intake; every
 * one of them must stay honest (empty = unknown, never a guess).
 */
import { describe, expect, it } from "vitest";
import { ideaCreateSchema } from "@/lib/validation/schemas";
import {
  buildScoreSuggestionMessages,
  ideaAutofillSchema,
  ideaIntakeSchema,
  normalizeAutofill,
  normalizeIdeaIntake,
  renderDeepProfileText,
} from "@/lib/ai/helpers";
import {
  AI_TRACKED_FIELDS,
  composeFieldSources,
  parseFieldSources,
  serializeFieldSources,
} from "@/lib/provenance";
import {
  buildMergePlan,
  unionDeepArrays,
  type MergeIdeaRow,
} from "@/modules/ideas/merge-plan";

/* ------------------------------- schemas ------------------------------- */

describe("ideaCreateSchema — the deep profile arrays", () => {
  it("defaults all three arrays to empty (honest absence)", () => {
    const parsed = ideaCreateSchema.parse({ title: "فروشگاه کیف دست‌دوز" });
    expect(parsed.revenuePaths).toEqual([]);
    expect(parsed.features).toEqual([]);
    expect(parsed.competitors).toEqual([]);
  });

  it("wave #67 — defaults the five comprehensive arrays to empty too", () => {
    const parsed = ideaCreateSchema.parse({ title: "فروشگاه کیف دست‌دوز" });
    expect(parsed.strengths).toEqual([]);
    expect(parsed.weaknesses).toEqual([]);
    expect(parsed.productionSteps).toEqual([]);
    expect(parsed.advertisingChannels).toEqual([]);
    expect(parsed.acquisitionChannels).toEqual([]);
  });

  it("wave #67 — accepts well-formed comprehensive rows", () => {
    const parsed = ideaCreateSchema.parse({
      title: "فروشگاه کیف دست‌دوز",
      strengths: [{ point: "تولید بدون کارخانه", why: "سرمایهٔ اولیه نصف می‌شود" }],
      weaknesses: [{ point: "وابسته به تأمین‌کنندهٔ واحد", fix: "قرارداد با تأمین‌کنندهٔ دوم" }],
      productionSteps: [{ stage: "نمونه‌سازی", detail: "سه نمونه تا پایان ماه" }],
      advertisingChannels: [{ channel: "اینستاگرام", tactic: "ویدیو کوتاه", notes: "" }],
      acquisitionChannels: [{ channel: "پیش‌فروش", approach: "کد تخفیف برای ۱۰ خرید اول", notes: "" }],
    });
    expect(parsed.strengths).toHaveLength(1);
    expect(parsed.weaknesses[0].fix).toContain("تأمین‌کنندهٔ دوم");
    expect(parsed.productionSteps[0].stage).toBe("نمونه‌سازی");
    expect(parsed.advertisingChannels[0].channel).toBe("اینستاگرام");
    expect(parsed.acquisitionChannels[0].approach).toContain("کد تخفیف");
  });

  it("wave #67 — rejects a keyless row and an over-cap array", () => {
    expect(() => ideaCreateSchema.parse({ title: "t", strengths: [{ point: "" }] })).toThrow();
    expect(() =>
      ideaCreateSchema.parse({ title: "t", weaknesses: [{ point: "", fix: "x" }] })
    ).toThrow();
    expect(() => ideaCreateSchema.parse({ title: "t", productionSteps: [{ stage: "" }] })).toThrow();
    expect(() =>
      ideaCreateSchema.parse({ title: "t", advertisingChannels: [{ channel: "x".repeat(121) }] })
    ).toThrow();
    const nine = Array.from({ length: 9 }, (_, i) => ({ point: `مزیت ${i}` }));
    expect(() => ideaCreateSchema.parse({ title: "t", strengths: nine })).toThrow();
  });

  it("accepts well-formed structured rows", () => {
    const parsed = ideaCreateSchema.parse({
      title: "فروشگاه کیف دست‌دوز",
      revenuePaths: [
        { model: "اشتراک ماهانه", pricing: "۲۰۰ هزار تومان در ماه", notes: "پس از ۱۰۰ مشتری" },
      ],
      features: [{ title: "سفارش‌سازی رنگ", detail: "انتخاب رنگ و سایز در صفحه محصول" }],
      competitors: [
        {
          name: "فروشگاه‌های حضوری کیف",
          url: "",
          capabilities: "لمس فیزیکی محصول",
          pros: "اعتماد بیشتر مشتری",
          cons: "قیمت بالاتر و تنوع کمتر",
        },
      ],
    });
    expect(parsed.revenuePaths).toHaveLength(1);
    expect(parsed.features).toHaveLength(1);
    expect(parsed.competitors).toHaveLength(1);
    expect(parsed.competitors[0].cons).toContain("تنوع کمتر");
  });

  it("rejects an entry without its key field and an over-cap array", () => {
    expect(() =>
      ideaCreateSchema.parse({ title: "t", competitors: [{ name: "", pros: "x" }] })
    ).toThrow();
    const nine = Array.from({ length: 9 }, (_, i) => ({ title: `امکان ${i}` }));
    expect(() => ideaCreateSchema.parse({ title: "t", features: nine })).toThrow();
    expect(() =>
      ideaCreateSchema.parse({
        title: "t",
        competitors: [{ name: "x".repeat(121) }],
      })
    ).toThrow();
  });
});

/* --------------------------- AI normalization --------------------------- */

describe("normalizeAutofill / normalizeIdeaIntake — deep profile clamps", () => {
  const bulky = {
    description: "توضیح کامل ایده اینجا نوشته می‌شود",
    problem: "مسئله‌ای که حل می‌کند",
    targetCustomer: "مشتری هدف",
    revenueModel: "فروش مستقیم",
    capitalNotes: "سرمایه کم",
    difficultyNotes: "تأمین",
    riskNotes: "ریسک",
    category: "سایر",
    tags: ["ایده نو", "کسب‌وکار"],
    features: [
      ...Array.from({ length: 5 }, (_, i) => ({ title: `امکان ${i}`, detail: "توضیح" })),
      { title: "", detail: "خالی باید حذف شود" },
    ],
    revenuePaths: Array.from({ length: 5 }, (_, i) => ({
      model: `راه ${i}`,
      pricing: "",
      notes: "",
    })),
    competitors: [
      {
        name: "رقیب واقعی缺",
        url: "https://example.com/real",
        capabilities: "",
        pros: "",
        cons: "",
      },
      { name: "رقیب با لینک جعلی", url: "منبع نامطمئن", capabilities: "", pros: "", cons: "" },
      { name: "", url: "", capabilities: "", pros: "", cons: "" },
    ],
  };

  it("clamps to the AI caps, drops empty keys, cleans scripts and URLs (autofill)", () => {
    const parsed = ideaAutofillSchema.parse(bulky);
    const norm = normalizeAutofill(parsed);
    expect(norm.features).toHaveLength(4); // DEEP_PROFILE_AI_MAX.features
    expect(norm.revenuePaths).toHaveLength(3); // DEEP_PROFILE_AI_MAX.revenuePaths
    expect(norm.competitors).toHaveLength(2); // empty-name entry dropped
    expect(norm.competitors[0].name).not.toContain("缺");
    expect(norm.competitors[0].url).toBe("https://example.com/real");
    // The implausible citation never survives normalization — it degrades to "".
    expect(norm.competitors[1].url).toBe("");
    expect(norm.features.every((f) => f.title.length > 0)).toBe(true);
  });

  it("wave #67 — clamps the comprehensive families to their AI caps and drops empty keys", () => {
    const parsed = ideaAutofillSchema.parse({
      ...bulky,
      strengths: [
        ...Array.from({ length: 4 }, (_, i) => ({ point: `مزیت ${i}`, why: "چرایی" })),
        { point: "", why: "خالی باید حذف شود" },
      ],
      weaknesses: [
        ...Array.from({ length: 4 }, (_, i) => ({ point: `عیب ${i}`, fix: `رفع ${i}` })),
        { point: "", fix: "" },
      ],
      productionSteps: Array.from({ length: 6 }, (_, i) => ({ stage: `مرحله ${i}`, detail: "" })),
      advertisingChannels: Array.from({ length: 5 }, (_, i) => ({ channel: `کانال ${i}`, tactic: "", notes: "" })),
      acquisitionChannels: Array.from({ length: 5 }, (_, i) => ({ channel: `راه ${i}`, approach: "", notes: "" })),
    });
    const norm = normalizeAutofill(parsed);
    expect(norm.strengths).toHaveLength(3); // DEEP_PROFILE_AI_MAX.strengths
    expect(norm.weaknesses).toHaveLength(3);
    expect(norm.productionSteps).toHaveLength(4);
    expect(norm.advertisingChannels).toHaveLength(3);
    expect(norm.acquisitionChannels).toHaveLength(3);
    expect(norm.strengths.every((s) => s.point.length > 0)).toBe(true);
  });

  it("drops an implausible model-claimed URL at normalization (intake path)", () => {
    const parsed = ideaIntakeSchema.parse({
      ...bulky,
      title: "ایدهٔ آزمایشی",
      competitors: [
        { name: "رقیب", url: "منبع جعلی", capabilities: "", pros: "", cons: "" },
        { name: "رقیب دوم", url: "https://real.example.com", capabilities: "", pros: "", cons: "" },
      ],
      unknowns: ["features", "competitors", "revenuePaths"],
      questions: [],
      confidence: 70,
    });
    const norm = normalizeIdeaIntake(parsed);
    expect(norm.competitors[0].url).toBe("");
    expect(norm.competitors[1].url).toBe("https://real.example.com");
    expect(norm.unknowns).toContain("competitors");
  });
});

/* ------------------------------ provenance ------------------------------ */

describe("provenance — the deep arrays ride the 7-tag ledger", () => {
  it("AI_TRACKED_FIELDS includes the three deep fields", () => {
    for (const f of ["revenuePaths", "features", "competitors"]) {
      expect(AI_TRACKED_FIELDS).toContain(f);
    }
  });

  it("wave #67 — AI_TRACKED_FIELDS includes the five comprehensive families", () => {
    for (const f of [
      "strengths",
      "weaknesses",
      "productionSteps",
      "advertisingChannels",
      "acquisitionChannels",
    ]) {
      expect(AI_TRACKED_FIELDS).toContain(f);
    }
  });

  it("AI_INTAKE marks deep fields EXTRACTED until user confirmation", () => {
    const ledger = composeFieldSources({
      intakeSource: "AI_INTAKE",
      confirmedFields: ["competitors"],
    });
    expect(ledger.competitors.tag).toBe("USER_CONFIRMED");
    expect(ledger.features.tag).toBe("EXTRACTED");
    expect(ledger.revenuePaths.tag).toBe("EXTRACTED");
    // Roundtrip through the stored JSON column.
    const restored = parseFieldSources(serializeFieldSources(ledger));
    expect(restored.features.tag).toBe("EXTRACTED");
    expect(restored.competitors.tag).toBe("USER_CONFIRMED");
  });

  it("an explicit RESEARCHED flag with sourceUrl overrides the base tag", () => {
    const ledger = composeFieldSources({
      intakeSource: "AI_INTAKE",
      confirmedFields: [],
      fieldFlags: { competitors: { tag: "RESEARCHED", sourceUrl: "https://example.com/market" } },
    });
    expect(ledger.competitors).toMatchObject({
      tag: "RESEARCHED",
      sourceUrl: "https://example.com/market",
    });
  });
});

/* -------------------------------- merge -------------------------------- */

function row(overrides: Partial<MergeIdeaRow>): MergeIdeaRow {
  return {
    title: "ایده",
    description: "",
    problem: "",
    targetCustomer: "",
    revenueModel: "",
    capitalNotes: "",
    difficultyNotes: "",
    riskNotes: "",
    category: "",
    tags: "[]",
    researchLinks: "[]",
    fieldSources: "{}",
    features: "[]",
    competitors: "[]",
    revenuePaths: "[]",
    strengths: "[]",
    weaknesses: "[]",
    productionSteps: "[]",
    advertisingChannels: "[]",
    acquisitionChannels: "[]",
    ...overrides,
  };
}

describe("merge — deep arrays UNION by entry key, never overwritten", () => {
  it("unionDeepArrays dedupes case-insensitively and keeps primary order", () => {
    const unioned = unionDeepArrays(
      "competitors",
      JSON.stringify([{ name: "رقیب الف", pros: "ارزان" }]),
      JSON.stringify([
        { name: "رقیب الف", pros: "نسخهٔ دوم" },
        { name: "رقیب ب", cons: "کند" },
        { name: "", cons: "بدون کلید" },
      ])
    );
    expect(unioned).toHaveLength(2);
    expect(unioned[0].pros).toBe("ارزان"); // primary wins — never overwritten
    expect(unioned[1].name).toBe("رقیب ب");
  });

  it("the plan reports exactly the entries the union will ADD", () => {
    const plan = buildMergePlan(
      row({
        title: "اصلی",
        features: JSON.stringify([{ title: "سفارش‌سازی" }]),
        competitors: JSON.stringify([{ name: "رقیب الف" }]),
      }),
      row({
        title: "دوم",
        features: JSON.stringify([{ title: "سفارش‌سازی" }, { title: "ارسال سریع" }]),
        competitors: JSON.stringify([{ name: "رقیب ب" }]),
        revenuePaths: JSON.stringify([{ model: "اشتراک" }]),
      }),
      false
    );
    const byField = Object.fromEntries(plan.deepArraysToAdd.map((d) => [d.field, d.addCount]));
    expect(byField.features).toBe(1); // سفارش‌سازی deduped, ارسال سریع added
    expect(byField.competitors).toBe(1);
    expect(byField.revenuePaths).toBe(1);
    expect(plan.summary).toContain("اجتماع می‌شوند");
  });

  it("wave #67 — unions the comprehensive families by their entry keys", () => {
    const plan = buildMergePlan(
      row({
        title: "اصلی",
        strengths: JSON.stringify([{ point: "تولید بدون کارخانه" }]),
        weaknesses: JSON.stringify([{ point: "وابستگی به تأمین‌کننده", fix: "راه اول" }]),
        productionSteps: JSON.stringify([{ stage: "نمونه‌سازی" }]),
      }),
      row({
        title: "دوم",
        strengths: JSON.stringify([{ point: "تولید بدون کارخانه" }, { point: "مزیت دوم" }]),
        // Same point → deduped (the primary's fix wins); a NEW point → added.
        weaknesses: JSON.stringify([
          { point: "وابستگی به تأمین‌کننده", fix: "راه دوم" },
          { point: "عیب دوم" },
        ]),
        advertisingChannels: JSON.stringify([{ channel: "اینستاگرام" }]),
        acquisitionChannels: JSON.stringify([{ channel: "پیش‌فروش" }]),
      }),
      false
    );
    const byField = Object.fromEntries(plan.deepArraysToAdd.map((d) => [d.field, d.addCount]));
    expect(byField.strengths).toBe(1); // تولید بدون کارخانه deduped, مزیت دوم added
    expect(byField.weaknesses).toBe(1); // shared point deduped (primary fix kept), عیب دوم added
    expect(byField.advertisingChannels).toBe(1);
    expect(byField.acquisitionChannels).toBe(1);
    expect(byField.productionSteps).toBeUndefined(); // identical entry → nothing to add
    const unionedWeakness = unionDeepArrays(
      "weaknesses",
      JSON.stringify([{ point: "عیب مشترک", fix: "راه اصلی" }]),
      JSON.stringify([{ point: "عیب مشترک", fix: "راه دوم" }])
    );
    expect(unionedWeakness).toHaveLength(1);
    expect(unionedWeakness[0].fix).toBe("راه اصلی"); // primary wins
  });

  it("an all-empty deep profile reports honestly that nothing is added", () => {
    const plan = buildMergePlan(row({ title: "اصلی" }), row({ title: "دوم" }), false);
    expect(plan.deepArraysToAdd).toEqual([]);
    expect(plan.summary).toContain("اضافه نمی‌شود");
  });
});

/* ------------------------- score-suggestion prompt ------------------------- */

describe("renderDeepProfileText + score prompt wiring", () => {
  it("renders compact Persian lines and degrades to empty strings", () => {
    const text = renderDeepProfileText({
      features: JSON.stringify([{ title: "سفارش‌سازی", detail: "رنگ و سایز" }]),
      competitors: JSON.stringify([
        { name: "رقیب الف", capabilities: "فروش حضوری", pros: "اعتماد", cons: "گران" },
      ]),
      revenuePaths: JSON.stringify([{ model: "اشتراک", pricing: "۲۰۰ هزار", notes: "" }]),
    });
    expect(text.features).toContain("سفارش‌سازی");
    expect(text.features).toContain("رنگ و سایز");
    expect(text.competitors).toContain("رقیب الف");
    expect(text.competitors).toContain("گران");
    expect(text.revenuePaths).toContain("اشتراک");

    const empty = renderDeepProfileText({ features: "[]", competitors: "[]", revenuePaths: "[]" });
    expect(empty).toEqual({
      features: "",
      competitors: "",
      revenuePaths: "",
      strengths: "",
      weaknesses: "",
      productionSteps: "",
      advertisingChannels: "",
      acquisitionChannels: "",
    });

    const garbage = renderDeepProfileText({ features: "not-json", competitors: "[]", revenuePaths: "[]" });
    expect(garbage.features).toBe("");
  });

  it("wave #67 — renders the comprehensive families and feeds the score prompt", () => {
    const text = renderDeepProfileText({
      features: "[]",
      competitors: "[]",
      revenuePaths: "[]",
      strengths: JSON.stringify([{ point: "تولید بدون کارخانه", why: "سرمایه کمتر" }]),
      weaknesses: JSON.stringify([{ point: "وابستگی", fix: "تأمین‌کنندهٔ دوم" }]),
      productionSteps: JSON.stringify([{ stage: "نمونه‌سازی", detail: "" }]),
      advertisingChannels: JSON.stringify([{ channel: "اینستاگرام", tactic: "ویدیو", notes: "" }]),
      acquisitionChannels: JSON.stringify([{ channel: "پیش‌فروش", approach: "کد تخفیف", notes: "" }]),
    });
    expect(text.strengths).toContain("تولید بدون کارخانه");
    expect(text.weaknesses).toContain("تأمین‌کنندهٔ دوم");
    expect(text.productionSteps).toContain("نمونه‌سازی");
    expect(text.advertisingChannels).toContain("اینستاگرام");
    expect(text.acquisitionChannels).toContain("پیش‌فروش");

    const prompt = buildScoreSuggestionMessages({
      title: "کیف دست‌دوز",
      description: "",
      problem: "",
      targetCustomer: "",
      revenueModel: "",
      capitalNotes: "",
      difficultyNotes: "",
      riskNotes: "",
      features: "",
      competitors: "",
      revenuePaths: "",
      strengths: text.strengths,
      weaknesses: text.weaknesses,
      productionSteps: text.productionSteps,
      advertisingChannels: text.advertisingChannels,
      acquisitionChannels: text.acquisitionChannels,
      category: "",
    });
    expect(prompt[1].content).toContain("مزیت‌های ثبت‌شدهٔ ایده:");
    expect(prompt[1].content).toContain("معایب ثبت‌شدهٔ ایده");
    expect(prompt[1].content).toContain("ساختار تولید ثبت‌شده:");
    expect(prompt[1].content).toContain("راه‌های تبلیغات ثبت‌شده:");
    expect(prompt[1].content).toContain("راه‌های مشتری‌گیری ثبت‌شده:");
  });

  it("the prompt includes deep lines only when the idea actually has them", () => {
    const withDeep = buildScoreSuggestionMessages({
      title: "کیف دست‌دوز",
      description: "",
      problem: "",
      targetCustomer: "",
      revenueModel: "",
      capitalNotes: "",
      difficultyNotes: "",
      riskNotes: "",
      features: "سفارش‌سازی رنگ",
      competitors: "رقیب الف — گران",
      revenuePaths: "",
      category: "",
    });
    expect(withDeep[1].content).toContain("امکانات ایده:");
    expect(withDeep[1].content).toContain("تحلیل رقبا");
    expect(withDeep[1].content).not.toContain("راه‌های درآمدی:");

    const withoutDeep = buildScoreSuggestionMessages({
      title: "کیف دست‌دوز",
      description: "",
      problem: "",
      targetCustomer: "",
      revenueModel: "",
      capitalNotes: "",
      difficultyNotes: "",
      riskNotes: "",
      features: "",
      competitors: "",
      revenuePaths: "",
      category: "",
    });
    expect(withoutDeep[1].content).not.toContain("تحلیل رقبا");
  });
});
