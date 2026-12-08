/**
 * Unit tests — similar idea detection + Persian normalization.
 */
import { describe, expect, it } from "vitest";
import {
  isSimilar,
  jaccardScore,
  normalizeText,
  pairSimilarityFromTokens,
  similarity,
  tokenize,
} from "@/modules/scoring/similar";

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

describe("pairSimilarityFromTokens — one honest verdict (decision #37)", () => {
  // The three former similarity copies (isSimilar containment, duplicate
  // scanner inline rule, list-decoration overlap/max) are unified: the pair
  // verdict MUST be exactly isSimilar's verdict over the same tokens.
  const pairs: Array<[string, string]> = [
    ["اپلیکیشن فروشگاه آنلاین", "فروشگاه آنلاین"],
    ["فروشگاه آنلاین کتاب", "فروشگاه آنلاین کتاب"],
    ["ربات تلگرام یادگیری لغت", "داشبورد مالی شخصی"],
    ["سامانه رزرو نوبت کلینیک", "سامانه رزرو نوبت کلینیک دندانپزشکی"],
    ["اپ نسخه ۲ يك فروشگاه", "اپ نسخه 2 یک فروشگاه"],
    ["مدیریت مخارج ماهانه", "مخارج ماهانه"],
    ["دوربین هوشمند پارکینگ", "دوربین پارکینگ"],
  ];
  for (const [a, b] of pairs) {
    it(`verdict parity for «${a}» ↔ «${b}»`, () => {
      const ta = tokenize(a);
      const tb = tokenize(b);
      const pair = pairSimilarityFromTokens(new Set(ta), new Set(tb), ta.length, tb.length);
      expect(pair.similar).toBe(isSimilar(a, b));
    });
  }

  it("containment: a short title fully covered by another still counts", () => {
    const ta = tokenize("فروشگاه آنلاین کتاب");
    const tb = tokenize(
      "فروشگاه آنلاین کتاب با اپلیکیشن موبایل و پرداخت آنی و باشگاه مشتریان و انبار هوشمند"
    );
    const pair = pairSimilarityFromTokens(new Set(ta), new Set(tb), ta.length, tb.length);
    expect(pair.similar).toBe(true);
    expect(pair.score).toBeLessThan(0.3); // below the Jaccard threshold — the containment rule carried it
  });

  it("jaccardScore is symmetric and exact-match equals 1", () => {
    const a = new Set(tokenize("فروشگاه آنلاین کتاب"));
    const b = new Set(tokenize("کتاب فروشگاه آنلاین"));
    expect(jaccardScore(a, b)).toBe(1);
    expect(jaccardScore(a, b)).toBe(jaccardScore(b, a));
    expect(jaccardScore(a, new Set())).toBe(0);
  });

  it("the list bucket and the duplicate scanner now agree on the same number", () => {
    // decision #37: MERGE_CANDIDATE (≥0.6 on the list) and دوگانه‌یاب
    // (pairSimilarity) read the same Jaccard — a pair the scanner flags at
    // 0.65 cannot be invisible to the list badge any more.
    const a = new Set(tokenize("اپلیکیشن فروشگاه آنلاین کتاب"));
    const b = new Set(tokenize("فروشگاه آنلاین کتاب الکترونیکی"));
    const { score } = pairSimilarityFromTokens(a, b, 4, 4);
    expect(jaccardScore(a, b)).toBe(score);
    expect(score).toBeGreaterThanOrEqual(0.6);
  });
});
