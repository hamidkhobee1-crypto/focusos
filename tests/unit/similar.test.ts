/**
 * Unit tests — similar idea detection + Persian normalization.
 */
import { describe, expect, it } from "vitest";
import { isSimilar, normalizeText, similarity, tokenize } from "@/modules/scoring/similar";

describe("persian normalization", () => {
  it("maps Arabic Yeh/Kaf to Persian forms", () => {
    expect(normalizeText("دListViewي")).toContain("ی");
    expect(normalizeText("كالا")).toBe("کالا");
  });

  it("removes ZWNJ and diacritics", () => {
    expect(normalizeText("می\u200cخواهم")).toBe("می خواهم");
  });

  it("converts Persian digits to Latin", () => {
    expect(normalizeText("اپ نسخه ۲")).toContain("2");
  });
});

describe("tokenize", () => {
  it("drops stopwords and single chars", () => {
    const t = tokenize("فروشگاه آنلاین برای فروش کتاب");
    expect(t).toContain("فروشگاه");
    expect(t).not.toContain("برای");
  });
});

describe("similarity", () => {
  it("identical titles score 1", () => {
    expect(similarity("فروشگاه آنلاین کتاب", "فروشگاه آنلاین کتاب").score).toBe(1);
  });

  it("unrelated titles score low", () => {
    expect(similarity("فروشگاه آنلاین کتاب", "مدیر جلسات تیمی").score).toBeLessThan(0.2);
  });

  it("isSimilar flags near-duplicates", () => {
    expect(isSimilar("اپلیکیشن فروشگاه آنلاین", "فروشگاه آنلاین")).toBe(true);
    expect(isSimilar("ربات تلگرام یادگیری لغت", "داشبورد مالی شخصی")).toBe(false);
  });
});
