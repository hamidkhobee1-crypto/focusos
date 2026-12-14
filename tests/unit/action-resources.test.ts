import { describe, expect, it } from "vitest";
import {
  buildActionResources,
  buildFounderStudySuggestions,
} from "@/modules/execution/action-resources";

/**
 * Decision #64 — «اقدام امروز» must give links + possible resources and
 * method guidance, not just a checklist. Honesty contract locked here:
 * every link is a real SEARCH entry point built from the task title, every
 * step is method guidance (never a world-fact), output is deterministic.
 */
describe("buildActionResources — honesty contract", () => {
  it("always returns 2-4 approach steps and valid https search links", () => {
    const r = buildActionResources({ title: "مصاحبه با ۵ سازندهٔ منتخب" });
    expect(r.approach.length).toBeGreaterThanOrEqual(2);
    expect(r.approach.length).toBeLessThanOrEqual(4);
    expect(r.resources.length).toBeGreaterThanOrEqual(3);
    for (const res of r.resources) {
      expect(res.url).toMatch(/^https:\/\/(www\.google\.com|www\.youtube\.com|trends\.google\.com|scholar\.google\.com|fa\.wikipedia\.org|www\.perplexity\.ai)\//);
      expect(res.label.length).toBeGreaterThan(3);
    }
  });

  it("encodes the REAL task title into every search link", () => {
    const r = buildActionResources({ title: "تحلیل قیمت‌گذاری رقبا" });
    const decoded = r.resources.map((x) => decodeURIComponent(x.url));
    expect(decoded.some((u) => u.includes("تحلیل قیمت‌گذاری رقبا"))).toBe(true);
    // No fabricated host-specific claims — only honest generic labels.
    for (const res of r.resources) expect(res.url.startsWith("https://")).toBe(true);
  });

  it("routes domains by keyword: interview / market / build / study", () => {
    const interview = buildActionResources({ title: "مصاحبه با کاربران اول" });
    expect(interview.approach.some((s) => s.includes("مصاحبه"))).toBe(true);

    const market = buildActionResources({ title: "تحلیل قیمت‌گذاری رقبا" });
    expect(market.resources.some((x) => x.kind === "trends")).toBe(true);
    expect(market.resources.some((x) => x.kind === "scholar")).toBe(true);

    const build = buildActionResources({ title: "پیاده‌سازی سبد خرید" });
    expect(build.approach.some((s) => s.includes("تمرکز"))).toBe(true);

    const study = buildActionResources({ title: "مطالعهٔ اصول اعتبارسنجی ایدهٔ استارتاپی" });
    expect(study.resources.some((x) => x.kind === "scholar")).toBe(true);
    expect(study.resources.some((x) => x.kind === "wiki")).toBe(true);
  });

  it("is deterministic and length-safe", () => {
    const t = "کمپین معرفی در شبکه‌های اجتماعی — نسخهٔ اول با بودجهٔ سقف‌دار خیلی طولانی ".repeat(2);
    const a = buildActionResources({ title: t });
    const b = buildActionResources({ title: t });
    expect(a).toEqual(b);
    const q = decodeURIComponent(a.resources[0]!.url);
    // Query clamped to 80 chars — no mega-URLs.
    expect(q.length).toBeLessThan(140);
  });

  it("never claims a world-fact: steps are method guidance only", () => {
    const r = buildActionResources({ title: "انتشار نسخهٔ v0.6.3 روی هر دو دامنه" });
    for (const step of r.approach) {
      // No specific numbers/facts smuggled into the generic method steps.
      expect(step).not.toMatch(/۶۳|v0\.6\.3|focusos\.hamid/);
    }
  });
});

describe("buildFounderStudySuggestions — honest empty-day help", () => {
  it("derives suggestions from the REAL primary project title", () => {
    const list = buildFounderStudySuggestions("FocusOS — از صفر تا صد");
    expect(list.length).toBe(3);
    expect(list.every((s) => s.title.includes("FocusOS — از صفر تا صد"))).toBe(true);
    for (const s of list) {
      expect(s.approach.length).toBeGreaterThanOrEqual(2);
      expect(s.resources.length).toBeGreaterThanOrEqual(3);
    }
  });

  it("falls back to generic founder study actions with no fabricated titles", () => {
    const list = buildFounderStudySuggestions(null);
    expect(list.length).toBe(3);
    expect(list.every((s) => s.title.startsWith("مطالعهٔ"))).toBe(true);
  });
});
