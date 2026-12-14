/**
 * Wave #59 unit tests — the deep-profile half of the comparison board
 * (مقایسهٔ عمیق). Joins wave #56 (the side-by-side scoring board) with wave
 * #57 (the structured deep profile): the board's second table renders the
 * STORED revenue paths / features / competitors verbatim — and, one rule
 * tighter than the scoring table, it has NO winner logic at all: a
 * qualitative list is displayed, never ranked. Empty means «not recorded»,
 * never «does not exist».
 * Wave #67 — the profile goes comprehensive: the five new families
 * (strengths / weaknesses with fix paths / production steps / advertising /
 * acquisition) ride the SAME defensive parse, the SAME caps and the SAME
 * no-ranking rule — eight rows, one honest display.
 */
import { describe, expect, it } from "vitest";
import {
  buildDeepProfileComparison,
  DEEP_ARRAY_CAP,
  DEEP_CELL_VISIBLE,
  parseStoredDeepProfile,
  type DeepProfileIdeaInput,
} from "@/modules/ideas/comparison";

const makeIdea = (overrides: Partial<DeepProfileIdeaInput> & { id: string }): DeepProfileIdeaInput => ({
  title: `ایدهٔ ${overrides.id}`,
  revenuePaths: [],
  features: [],
  competitors: [],
  strengths: [],
  weaknesses: [],
  productionSteps: [],
  advertisingChannels: [],
  acquisitionChannels: [],
  ...overrides,
});

/** The full honest-empties shape the defensive parser always returns. */
const EMPTY_DEEP = {
  revenuePaths: [],
  features: [],
  competitors: [],
  strengths: [],
  weaknesses: [],
  productionSteps: [],
  advertisingChannels: [],
  acquisitionChannels: [],
};

describe("parseStoredDeepProfile — the defensive wire truth", () => {
  it("round-trips valid stored arrays verbatim (clamped to the form caps)", () => {
    const parsed = parseStoredDeepProfile({
      revenuePaths: [{ model: "اشتراک ماهانه", pricing: "۲۰۰ هزار تومان", notes: "شرط: ۵۰ کاربر" }],
      features: [{ title: "رادار فرصت", detail: "تحلیل خودکار" }],
      competitors: [{ name: "رقیب نمونه", url: "https://example.com", capabilities: "", pros: "سریع", cons: "گران" }],
    });
    expect(parsed).toEqual({
      ...EMPTY_DEEP,
      revenuePaths: [{ model: "اشتراک ماهانه", pricing: "۲۰۰ هزار تومان", notes: "شرط: ۵۰ کاربر" }],
      features: [{ title: "رادار فرصت", detail: "تحلیل خودکار" }],
      competitors: [{ name: "رقیب نمونه", url: "https://example.com", capabilities: "", pros: "سریع", cons: "گران" }],
    });
  });

  it("wave #67 — round-trips the five comprehensive families with their fix paths", () => {
    const parsed = parseStoredDeepProfile({
      strengths: [{ point: "تولید بدون کارخانه", why: "سرمایهٔ اولیه نصف می‌شود" }],
      weaknesses: [{ point: "وابسته به تأمین‌کنندهٔ واحد", fix: "قرارداد با تأمین‌کنندهٔ دوم" }],
      productionSteps: [{ stage: "نمونهٔ اولیه", detail: "سه نمونه تا پایان ماه" }],
      advertisingChannels: [{ channel: "اینستاگرام", tactic: "ویدیو کوتاه", notes: "" }],
      acquisitionChannels: [{ channel: "پیش‌فروش", approach: "کد تخفیف برای ۱۰ خرید اول", notes: "" }],
    });
    expect(parsed).toEqual({
      ...EMPTY_DEEP,
      strengths: [{ point: "تولید بدون کارخانه", why: "سرمایهٔ اولیه نصف می‌شود" }],
      weaknesses: [{ point: "وابسته به تأمین‌کنندهٔ واحد", fix: "قرارداد با تأمین‌کنندهٔ دوم" }],
      productionSteps: [{ stage: "نمونهٔ اولیه", detail: "سه نمونه تا پایان ماه" }],
      advertisingChannels: [{ channel: "اینستاگرام", tactic: "ویدیو کوتاه", notes: "" }],
      acquisitionChannels: [{ channel: "پیش‌فروش", approach: "کد تخفیف برای ۱۰ خرید اول", notes: "" }],
    });
  });

  it("degrades honestly on non-array / non-JSON-ish input — never a crash", () => {
    for (const bad of [null, undefined, 42, "متن خام", { nope: true }]) {
      expect(parseStoredDeepProfile({ revenuePaths: bad, features: bad, competitors: bad })).toEqual(EMPTY_DEEP);
    }
  });

  it("drops malformed entries instead of repairing them with a guess", () => {
    const parsed = parseStoredDeepProfile({
      revenuePaths: [{ pricing: "بدون نام" }, { model: "راه درست" }, 42, "خام"],
      features: [{ title: "" }, { detail: "بدون عنوان" }, { title: "امکان درست" }],
      competitors: [{ url: "https://example.com" }, { name: "رقیب درست" }],
      strengths: [{ why: "بدون نقطه" }, { point: "مزیت درست" }],
      weaknesses: [{ fix: "بدون عیب" }, { point: "عیب درست" }],
      productionSteps: [{ detail: "بدون مرحله" }, { stage: "مرحلهٔ درست" }],
      advertisingChannels: [{ tactic: "بدون کانال" }, { channel: "کانال درست" }],
      acquisitionChannels: [{ approach: "بدون کانال" }, { channel: "کانال درست" }],
    });
    expect(parsed.revenuePaths).toEqual([{ model: "راه درست", pricing: "", notes: "" }]);
    expect(parsed.features).toEqual([{ title: "امکان درست", detail: "" }]);
    expect(parsed.competitors).toEqual([{ name: "رقیب درست", url: "", capabilities: "", pros: "", cons: "" }]);
    expect(parsed.strengths).toEqual([{ point: "مزیت درست", why: "" }]);
    expect(parsed.weaknesses).toEqual([{ point: "عیب درست", fix: "" }]);
    expect(parsed.productionSteps).toEqual([{ stage: "مرحلهٔ درست", detail: "" }]);
    expect(parsed.advertisingChannels).toEqual([{ channel: "کانال درست", tactic: "", notes: "" }]);
    expect(parsed.acquisitionChannels).toEqual([{ channel: "کانال درست", approach: "", notes: "" }]);
  });

  it("clamps every string to the same caps the form schema enforces", () => {
    const long = (n: number) => "x".repeat(n);
    const parsed = parseStoredDeepProfile({
      revenuePaths: [{ model: long(300), pricing: long(300), notes: long(1000) }],
      features: [{ title: long(300), detail: long(1000) }],
      competitors: [{ name: long(300), url: long(1000), capabilities: long(1000), pros: long(1000), cons: long(1000) }],
    });
    expect(parsed.revenuePaths[0]?.model.length).toBe(120);
    expect(parsed.revenuePaths[0]?.pricing.length).toBe(200);
    expect(parsed.revenuePaths[0]?.notes.length).toBe(600);
    expect(parsed.features[0]?.title.length).toBe(120);
    expect(parsed.features[0]?.detail.length).toBe(600);
    expect(parsed.competitors[0]?.name.length).toBe(120);
    expect(parsed.competitors[0]?.url.length).toBe(500);
    expect(parsed.competitors[0]?.capabilities.length).toBe(600);
  });

  it("enforces the 8-row cap per array (extra stored rows are dropped, not shown)", () => {
    const parsed = parseStoredDeepProfile({
      revenuePaths: Array.from({ length: 11 }, (_, i) => ({ model: `راه ${i + 1}` })),
      features: Array.from({ length: 12 }, (_, i) => ({ title: `امکان ${i + 1}` })),
      competitors: Array.from({ length: 13 }, (_, i) => ({ name: `رقیب ${i + 1}` })),
    });
    expect(parsed.revenuePaths).toHaveLength(DEEP_ARRAY_CAP);
    expect(parsed.features).toHaveLength(DEEP_ARRAY_CAP);
    expect(parsed.competitors).toHaveLength(DEEP_ARRAY_CAP);
  });
});

describe("buildDeepProfileComparison — stored content, never ranked", () => {
  it("returns null outside the 2..4 selection bounds and dedupes ids", () => {
    const one = makeIdea({ id: "a" });
    expect(buildDeepProfileComparison([one])).toBeNull();
    expect(buildDeepProfileComparison([makeIdea({ id: "a" }), makeIdea({ id: "b" }), makeIdea({ id: "c" }), makeIdea({ id: "d" }), makeIdea({ id: "e" })])).toBeNull();
    expect(buildDeepProfileComparison([makeIdea({ id: "a" }), makeIdea({ id: "a" })])).toBeNull();
  });

  it("renders stored revenue paths in order with pricing joined, features by title", () => {
    const result = buildDeepProfileComparison([
      makeIdea({
        id: "a",
        revenuePaths: [
          { model: "اشتراک ماهانه", pricing: "۲۰۰ هزار تومان", notes: "" },
          { model: "خرید یک‌باره", pricing: "", notes: "" },
        ],
        features: [{ title: "رادار فرصت", detail: "" }, { title: "پروندهٔ رقیب", detail: "" }],
      }),
      makeIdea({ id: "b" }),
    ]);
    expect(result).not.toBeNull();
    const revenueCells = result?.rows.find((r) => r.key === "revenuePaths")?.cells;
    expect(revenueCells?.[0]?.items).toEqual(["اشتراک ماهانه — ۲۰۰ هزار تومان", "خرید یک‌باره"]);
    expect(revenueCells?.[0]?.total).toBe(2);
    expect(revenueCells?.[1]?.total).toBe(0);
    const featureCells = result?.rows.find((r) => r.key === "features")?.cells;
    expect(featureCells?.[0]?.items).toEqual(["رادار فرصت", "پروندهٔ رقیب"]);
  });

  it("caps visible entries at 3 per cell and counts the overflow honestly", () => {
    const result = buildDeepProfileComparison([
      makeIdea({
        id: "a",
        revenuePaths: Array.from({ length: 5 }, (_, i) => ({ model: `راه ${i + 1}`, pricing: "", notes: "" })),
      }),
      makeIdea({ id: "b" }),
    ]);
    const cell = result?.rows.find((r) => r.key === "revenuePaths")?.cells[0];
    expect(cell?.items).toHaveLength(DEEP_CELL_VISIBLE);
    expect(cell?.items).toEqual(["راه 1", "راه 2", "راه 3"]);
    expect(cell?.overflow).toBe(2);
    expect(cell?.total).toBe(5);
  });

  it("counts competitor RESEARCHED backing (non-empty url) verbatim — never upgrades", () => {
    const result = buildDeepProfileComparison([
      makeIdea({
        id: "a",
        competitors: [
          { name: "تحقیق‌شده", url: "https://example.com", capabilities: "", pros: "", cons: "" },
          { name: "بی‌لینک", url: "", capabilities: "", pros: "", cons: "" },
          { name: "تحقیق‌شدهٔ دوم", url: "https://other.example.org", capabilities: "", pros: "", cons: "" },
        ],
      }),
      makeIdea({ id: "b" }),
    ]);
    const cell = result?.rows.find((r) => r.key === "competitors")?.cells[0];
    expect(cell?.total).toBe(3);
    expect(cell?.researched).toBe(2);
    expect(result?.summaries.find((s) => s.id === "a")?.text).toBe(
      "۰ راه درآمد، ۰ امکان، ۳ رقیب (۲ تحقیق‌شده)، ۰ مزیت، ۰ عیب، ۰ مرحلهٔ تولید، ۰ تبلیغ، ۰ مشتری‌گیری"
    );
    expect(result?.summaries.find((s) => s.id === "b")?.text).toBe("پروفایل عمیق ثبت نشده");
  });

  it("has NO winner logic: no best marks, no topId — displayed, never ranked", () => {
    const result = buildDeepProfileComparison([
      makeIdea({ id: "a", revenuePaths: [{ model: "x", pricing: "", notes: "" }] }),
      makeIdea({ id: "b", revenuePaths: [{ model: "y", pricing: "", notes: "" }, { model: "z", pricing: "", notes: "" }] }),
    ]);
    expect(result).not.toBeNull();
    expect(result && "topId" in result).toBe(false);
    for (const row of result?.rows ?? []) {
      for (const cell of row.cells) {
        expect(Object.keys(cell).sort()).toEqual(["items", "overflow", "researched", "total"]);
        expect(cell).not.toHaveProperty("best");
      }
    }
    expect(result?.advisory).toContain("مدرک بازار نیست");
    expect(result?.advisory).toContain("ثبت نشده");
  });

  it("keeps column order and titles aligned with the scoring board", () => {
    const result = buildDeepProfileComparison([makeIdea({ id: "a", title: "اول" }), makeIdea({ id: "b", title: "دوم" })]);
    expect(result?.columns).toEqual([
      { id: "a", title: "اول" },
      { id: "b", title: "دوم" },
    ]);
    // Wave #67 — eight rows now: the three #57 families + the five
    // comprehensive families, stored order preserved.
    expect(result?.rows.map((r) => r.key)).toEqual([
      "revenuePaths",
      "features",
      "competitors",
      "strengths",
      "weaknesses",
      "productionSteps",
      "advertisingChannels",
      "acquisitionChannels",
    ]);
    expect(result?.rows.map((r) => r.label)).toEqual([
      "راه‌های درآمدی",
      "امکانات ایده",
      "رقبا",
      "مزیت‌های ایده",
      "معایب و راه رفع",
      "ساختار تولید",
      "راه‌های تبلیغات",
      "راه‌های مشتری‌گیری",
    ]);
    expect(result?.summaries.map((s) => s.id)).toEqual(["a", "b"]);
  });

  it("wave #67 — renders the comprehensive families verbatim, weaknesses with their fix", () => {
    const result = buildDeepProfileComparison([
      makeIdea({
        id: "a",
        strengths: [
          { point: "تولید بدون کارخانه", why: "" },
          { point: "مزیت دوم", why: "" },
          { point: "مزیت سوم", why: "" },
          { point: "مزیت چهارم", why: "" },
        ],
        weaknesses: [{ point: "وابستگی به تأمین‌کننده", fix: "تأمین‌کنندهٔ دوم" }],
        productionSteps: [{ stage: "نمونه‌سازی", detail: "" }],
        advertisingChannels: [{ channel: "اینستاگرام", tactic: "", notes: "" }],
        acquisitionChannels: [{ channel: "پیش‌فروش", approach: "", notes: "" }],
      }),
      makeIdea({ id: "b" }),
    ]);
    expect(result).not.toBeNull();
    const strengthsCell = result?.rows.find((r) => r.key === "strengths")?.cells[0];
    expect(strengthsCell?.items).toEqual(["تولید بدون کارخانه", "مزیت دوم", "مزیت سوم"]);
    expect(strengthsCell?.overflow).toBe(1);
    const weaknessesCell = result?.rows.find((r) => r.key === "weaknesses")?.cells[0];
    expect(weaknessesCell?.items).toEqual(["وابستگی به تأمین‌کننده (تأمین‌کنندهٔ دوم)"]);
    const productionCell = result?.rows.find((r) => r.key === "productionSteps")?.cells[0];
    expect(productionCell?.items).toEqual(["نمونه‌سازی"]);
    const advertisingCell = result?.rows.find((r) => r.key === "advertisingChannels")?.cells[0];
    expect(advertisingCell?.items).toEqual(["اینستاگرام"]);
    const acquisitionCell = result?.rows.find((r) => r.key === "acquisitionChannels")?.cells[0];
    expect(acquisitionCell?.items).toEqual(["پیش‌فروش"]);
    // The summary counts every family — comprehensiveness is visible, never ranked.
    expect(result?.summaries.find((s) => s.id === "a")?.text).toContain("۴ مزیت");
    expect(result?.summaries.find((s) => s.id === "a")?.text).toContain("۱ عیب");
    expect(result?.summaries.find((s) => s.id === "a")?.text).toContain("۱ مرحلهٔ تولید");
  });
});
