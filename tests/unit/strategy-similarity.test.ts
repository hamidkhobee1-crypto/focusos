/**
 * Unit — wave #82: the strategy fingerprint & similarity module. The
 * meaningful-difference rule of the Bounded Persistence Engine is DETERMINISTIC
 * code, not a vibe: the normalized token Jaccard decides whether a new strategy
 * title is the same failed strategy (a rename or parameter tweak cannot dodge
 * the cap) or a genuinely different approach (different hypothesis/method/tool).
 */
import { describe, expect, it } from "vitest";
import {
  areSimilarTasks,
  isSameStrategy,
  normalizeText,
  similarity,
  strategyKey,
  tokens,
} from "@/lib/strategy-similarity";

describe("strategy fingerprint & similarity (wave #82)", () => {
  it("identical titles are trivially the same strategy (similarity 1)", () => {
    expect(similarity("فروش مستقیم به مشتری", "فروش مستقیم به مشتری")).toBe(1);
    expect(isSameStrategy("فروش مستقیم به مشتری", "فروش مستقیم به مشتری")).toBe(true);
  });

  it("cosmetic rewording cannot dodge the cap — same strategy", () => {
    // Same tokens, different order/decoration/casing.
    expect(isSameStrategy("فروش مستقیم به مشتری", "فروش مستقیم مشتری!")).toBe(true);
    // Latin casing differences are normalized away.
    expect(isSameStrategy("Campaign via Email", "campaign VIA email")).toBe(true);
  });

  it("a parameter tweak (version number) is NOT a new strategy", () => {
    // Digits are kept so «نسخهٔ ۱» vs «نسخهٔ ۲» collide as the same strategy.
    expect(isSameStrategy("فروش مستقیم نسخه ۱", "فروش مستقیم نسخه ۲")).toBe(true);
  });

  it("ZWNJ and Arabic/Persian character variants are unified", () => {
    expect(normalizeText("مستقيم")).toBe(normalizeText("مستقیم")); // ي→ی
    expect(normalizeText("کتــاب")).toBe(normalizeText("کتاب")); // tatweel
    expect(normalizeText("می‌فروشیم")).toBe("می فروشیم"); // ZWNJ → space
    expect(isSameStrategy("پست‌گذاری روزانه", "پست گذاری روزانه")).toBe(true);
  });

  it("genuinely different approaches stay below the same-strategy threshold", () => {
    // Different method + different tool: far below 0.6.
    expect(isSameStrategy("فروش با تماس تلفنی", "فروش با ایمیل مارکتینگ")).toBe(false);
    expect(similarity("تبلیغات اینستاگرام", "همکاری با اینفلوئنسر")).toBeLessThan(0.6);
  });

  it("stopwords and lone letters do not create fake differences", () => {
    expect(tokens("روش فروش با استفاده از تماس")).toEqual(["روش", "فروش", "تماس"]);
    // Dropping the connector does not change the fingerprint.
    expect(strategyKey("فروش مستقیم به مشتری")).toBe(strategyKey("فروش مستقیم مشتری"));
  });

  it("empty inputs are honest zeros, never NaN", () => {
    expect(similarity("", "")).toBe(1); // two empty sets — trivially identical
    expect(similarity("", "فروش")).toBe(0);
    expect(strategyKey("!!!")).toBe("");
  });

  it("similar-task retrieval threshold is advisory-grade, not strategy-grade", () => {
    expect(areSimilarTasks("جذب مشتری برای فروشگاه", "جذب مشتری برای فروشگاه آنلاین")).toBe(true);
    expect(areSimilarTasks("جذب مشتری برای فروشگاه", "طراحی لوگو برای برند")).toBe(false);
  });

  it("the drift-chain limit is documented by the numbers themselves", () => {
    // A→B→C where B~C scores just at/above the threshold while A~C stays far
    // below — per-PAIR comparison only, no transitive clustering (the honest
    // documented limit: greedy clustering compares against each cluster's
    // representative, and a genuinely ambiguous chain is not overclaimed).
    const a = "فروش در بازار محلی";
    const b = "فروش آنلاین با سایت محلی";
    const c = "فروش آنلاین با سایت جهانی";
    expect(similarity(a, b)).toBeLessThan(0.6);
    expect(similarity(b, c)).toBeGreaterThanOrEqual(0.6);
    expect(similarity(a, c)).toBeLessThan(0.6);
  });
});
