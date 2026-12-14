/**
 * Unit tests — merge plan (پیش‌نمایش ادغام). Pure contract: the plan the user
 * confirms is EXACTLY what the executing merge applies, because both compose
 * the same buildMergePlan. No db, no network.
 */
import { describe, expect, it } from "vitest";
import {
  buildMergePlan,
  travelProvenance,
  MERGE_FIELD_LABELS,
  type MergeIdeaRow,
} from "@/modules/ideas/merge-plan";
import { parseFieldSources } from "@/lib/provenance";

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

describe("buildMergePlan — what you see is what merges", () => {
  it("takes ONLY empty primary fields, labeled in Persian", () => {
    const plan = buildMergePlan(
      row({ title: "اصلی", description: "پُر از قبل", problem: "" }),
      row({ title: "دوم", description: "دومی", problem: "مسئلهٔ دومی", targetCustomer: "دانشجو" }),
      false
    );
    expect(plan.fieldsTaken.map((f) => f.field).sort()).toEqual(["problem", "targetCustomer"]);
    expect(plan.fieldsTaken.every((f) => f.label === MERGE_FIELD_LABELS[f.field])).toBe(true);
    // description is NOT taken — the primary already has one, and it is kept.
    expect(plan.fieldsKept.map((f) => f.field)).toContain("description");
    expect(plan.summary).toContain(MERGE_FIELD_LABELS.problem);
    expect(plan.summary).toContain("دست‌نخورده");
  });

  it("reports nothing-to-take honestly when the primary is already full", () => {
    const plan = buildMergePlan(
      row({ title: "اصلی", description: "پُر", problem: "پُر" }),
      row({ title: "دوم", description: "دومی", problem: "دومی" }),
      false
    );
    expect(plan.fieldsTaken).toEqual([]);
    expect(plan.summary).toContain("هیچ فیلدی منتقل نمی‌شود");
  });

  it("counts tag additions deduped against the primary's existing tags", () => {
    const plan = buildMergePlan(
      row({ title: "اصلی", tags: JSON.stringify(["کافه", "مطالعه"]) }),
      row({ title: "دوم", tags: JSON.stringify(["کافه", "کتاب‌خانه", "ساکت"]) }),
      false
    );
    expect(plan.tagsToAdd).toEqual(["کتاب‌خانه", "ساکت"]);
    expect(plan.summary).toContain("۲ برچسب جدید");
  });

  it("counts new research links by URL (duplicate URLs are not double-counted)", () => {
    const plan = buildMergePlan(
      row({
        title: "اصلی",
        researchLinks: JSON.stringify([{ title: "بازار", url: "https://a.example.com/x" }]),
      }),
      row({
        title: "دوم",
        researchLinks: JSON.stringify([
          { title: "بازار", url: "https://a.example.com/x" }, // duplicate → not counted
          { title: "رقیب", url: "https://a.example.com/y" },
        ]),
      }),
      false
    );
    expect(plan.linksToAddCount).toBe(1);
    expect(plan.summary).toContain("۱ لینک تحقیق");
  });

  it("warns when the absorbed idea carries its own analytic scores", () => {
    const plan = buildMergePlan(row({ title: "اصلی" }), row({ title: "دوم" }), true);
    expect(plan.absorbHasScores).toBe(true);
    expect(plan.summary).toContain("امتیاز تحلیلی");
    expect(plan.summary).toContain("منتقل نمی‌شود");
  });

  it("notePreview carries the merge note in machine field names (same shape the merge writes)", () => {
    const today = "2026-12-08";
    const plan = buildMergePlan(
      row({ title: "اصلی", problem: "" }),
      row({ title: "ایدهٔ دوم", problem: "مسئله" }),
      false,
      today
    );
    expect(plan.notePreview).toContain(`ادغام در ${today}`);
    expect(plan.notePreview).toContain("ایدهٔ دوم");
    expect(plan.notePreview).toContain("problem");
  });
});

describe("travelProvenance — honest source inheritance", () => {
  it("copies the absorbed entry only when the primary has none of its own", () => {
    const primaryLedger = parseFieldSources(
      JSON.stringify({ description: { tag: "USER_CONFIRMED", version: 2 } })
    );
    const absorbLedger = parseFieldSources(
      JSON.stringify({
        description: { tag: "EXTRACTED", version: 1 },
        problem: { tag: "EXTRACTED", version: 1 },
      })
    );
    travelProvenance(primaryLedger, absorbLedger, ["description", "problem"]);
    // Own confirmation never overwritten by the absorbed idea's AI tag.
    expect(primaryLedger.description).toMatchObject({ tag: "USER_CONFIRMED", version: 2 });
    // Taken field inherits the source row.
    expect(primaryLedger.problem).toMatchObject({ tag: "EXTRACTED", version: 1 });
  });

  it("leaves the ledger untouched for fields that were not taken", () => {
    const primaryLedger = parseFieldSources("{}");
    const absorbLedger = parseFieldSources(
      JSON.stringify({ category: { tag: "RESEARCHED", version: 3 } })
    );
    travelProvenance(primaryLedger, absorbLedger, []);
    expect(Object.keys(primaryLedger)).toEqual([]);
  });
});
