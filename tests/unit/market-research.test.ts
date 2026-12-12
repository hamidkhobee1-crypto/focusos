/**
 * Wave #52 (audit §5) contract tests — the REAL market-research layer of
 * the opportunities radar: query building from the user's own idea, honest
 * freshness classification (only real signals, always with its basis),
 * deterministic dedupe, hit sanitizing (http(s)-only URLs), and the
 * orchestrator's honest degradation (unconfigured / error / ok with stats).
 * Pure-module tests: the route is covered by its own integration tests.
 */
import { describe, expect, it } from "vitest";
import {
  RESEARCH_FRESHNESSES,
  RESEARCH_FRESHNESS_LABELS,
  RESEARCH_INTENTS,
  RESEARCH_INTENT_LABELS,
  buildResearchQueries,
  classifyFreshness,
  dedupeResearchHits,
  isJalaliLeap,
  jalaliToGregorian,
  normalizePersianDigits,
  normalizeUrlKey,
  parseProviderAge,
  runMarketResearch,
  sanitizeResearchHit,
  type ResearchHit,
} from "@/modules/opportunities/market-research";

const NOW = new Date("2026-12-11T00:00:00Z");

const idea = {
  title: "پلتفرم اعتبارسنجی ایده‌های استارتاپی",
  category: "SaaS",
  tags: JSON.stringify(["ai", "validation"]),
};

describe("buildResearchQueries", () => {
  it("builds exactly two queries for each of the four research intents", () => {
    const queries = buildResearchQueries(idea);
    expect(queries.length).toBe(8);
    for (const intent of RESEARCH_INTENTS) {
      expect(queries.filter((q) => q.intent === intent).length).toBe(2);
    }
  });

  it("carries the sanitized idea topic and caps the length", () => {
    const queries = buildResearchQueries(idea);
    expect(queries.every((q) => q.query.length <= 120)).toBe(true);
    expect(queries.some((q) => q.query.includes("اعتبارسنجی"))).toBe(true);
    expect(queries.some((q) => q.query.toLowerCase().includes("competitors"))).toBe(true);
  });

  it("strips control characters from the idea fields", () => {
    const hostile = buildResearchQueries({
      ...idea,
      title: "ایده\u0000 با نویسهٔ کنترلی\u001F مخفی",
    });
    for (const q of hostile) {
      expect(q.query).not.toMatch(/[\u0000-\u001F]/);
    }
  });

  it("still emits generic queries when the idea is empty (explicitly generic, not fabricated)", () => {
    const queries = buildResearchQueries({ title: "", category: "", tags: "[]" });
    expect(queries.length).toBe(8);
    expect(queries.every((q) => q.query.trim().length > 0)).toBe(true);
  });
});

describe("freshness — only real signals, always with its basis", () => {
  const base = (): ResearchHit => ({
    title: "نتیجهٔ واقعی جست‌وجو",
    url: "https://example.com/post",
    snippet: "خلاصهٔ نتیجه",
    domain: "example.com",
    intent: "competitors",
    freshness: "UNKNOWN",
  });

  it("classifies a provider ISO age as FRESH with the provider_age basis", () => {
    const hit = base();
    classifyFreshness(hit, "2026-10-01T00:00:00Z", NOW);
    expect(hit.freshness).toBe("FRESH");
    expect(hit.dateBasis).toBe("provider_age");
    expect(hit.publishedAt).toBe("2026-10-01");
  });

  it("parses the provider's relative age ('2 months ago') honestly", () => {
    const parsed = parseProviderAge("2 months ago", NOW);
    expect(parsed).not.toBeNull();
    expect(parsed?.basis).toBe("provider_age");
    // Fixed 30-day months (documented behavior): Dec 11 minus 60 days.
    expect(parsed?.date.toISOString().slice(0, 10)).toBe("2026-10-12");
  });

  it("leaves an unparseable age UNKNOWN instead of guessing", () => {
    const parsed = parseProviderAge("a long time ago", NOW);
    expect(parsed).toBeNull();
    const hit = base();
    classifyFreshness(hit, "a long time ago", NOW);
    expect(hit.freshness).toBe("UNKNOWN");
    expect(hit.dateBasis).toBeUndefined();
    expect(hit.publishedAt).toBeUndefined();
  });

  it("uses an explicit date inside the result text with the content_date basis", () => {
    const hit = { ...base(), snippet: "گزارش سال 2025/03/10 منتشر شد" };
    classifyFreshness(hit, undefined, NOW);
    expect(hit.freshness).toBe("AGING");
    expect(hit.dateBasis).toBe("content_date");
    expect(hit.publishedAt).toBe("2025-03-10");
  });

  it("labels content older than 24 months STALE", () => {
    const hit = { ...base(), snippet: "written on 2023-01-15" };
    classifyFreshness(hit, undefined, NOW);
    expect(hit.freshness).toBe("STALE");
  });

  it("never invents a date — no signal stays UNKNOWN with no basis", () => {
    const hit = base();
    classifyFreshness(hit, undefined, NOW);
    expect(hit.freshness).toBe("UNKNOWN");
    expect(hit.publishedAt).toBeUndefined();
    expect(hit.dateBasis).toBeUndefined();
  });

  it("treats a future date as malformed (not fresh)", () => {
    const hit = base();
    classifyFreshness(hit, "2027-06-01T00:00:00Z", NOW);
    expect(hit.freshness).toBe("UNKNOWN");
  });
});

describe("dedupe — deterministic, first occurrence wins", () => {
  it("collapses the same page under different tracking URLs", () => {
    expect(normalizeUrlKey("https://www.Example.com/post/?utm_source=x&id=3")).toBe(
      normalizeUrlKey("https://example.com/post?id=3")
    );
  });

  it("drops URL duplicates and same-host title duplicates, keeping the first intent", () => {
    const hit = (url: string, title: string, intent: ResearchHit["intent"]): ResearchHit => ({
      title,
      url,
      snippet: "",
      domain: "example.com",
      intent,
      freshness: "UNKNOWN",
    });
    const { hits, dropped } = dedupeResearchHits([
      hit("https://example.com/a", "رقبای واقعی", "competitors"),
      hit("https://example.com/a?utm_source=nl", "رقبای واقعی", "pricing"), // URL dup
      hit("https://example.com/b", "رقبای واقعی", "pricing"), // same host + title dup
      hit("https://example.com/c", "نتیجهٔ دیگر", "pricing"),
    ]);
    expect(dropped).toBe(2);
    expect(hits.length).toBe(2);
    expect(hits.every((h) => h.intent !== "pricing" || h.title === "نتیجهٔ دیگر")).toBe(true);
    expect(hits[0]?.intent).toBe("competitors");
  });
});

describe("sanitizeResearchHit", () => {
  it("rejects non-http(s) URLs outright (javascript:/data: never become links)", () => {
    expect(sanitizeResearchHit({ title: "t", url: "javascript:alert(1)", snippet: "" }, "competitors")).toBeNull();
    expect(sanitizeResearchHit({ title: "t", url: "data:text/html,x", snippet: "" }, "competitors")).toBeNull();
    expect(sanitizeResearchHit({ title: "t", url: "notaurl", snippet: "" }, "competitors")).toBeNull();
  });

  it("derives the real host, strips control chars and caps the lengths", () => {
    const hit = sanitizeResearchHit(
      {
        title: `عنوان${"\u0007"} واقعی`.padEnd(300, "x"),
        url: `https://example.com/p?q=${"a".repeat(60)}`,
        snippet: `خلاصه\u001F مخفی`,
      },
      "pricing"
    );
    expect(hit).not.toBeNull();
    expect(hit?.domain).toBe("example.com");
    expect(hit?.title.length).toBeLessThanOrEqual(200);
    expect(hit?.snippet).not.toMatch(/[\u0000-\u001F]/);
  });

  it("rejects a hit whose URL exceeds the 500-char safety cap", () => {
    expect(
      sanitizeResearchHit(
        { title: "عنوان", url: `https://example.com/p?q=${"a".repeat(600)}`, snippet: "" },
        "pricing"
      )
    ).toBeNull();
  });

  it("rejects a hit without a usable title", () => {
    expect(sanitizeResearchHit({ title: "   ", url: "https://example.com", snippet: "" }, "competitors")).toBeNull();
  });
});

describe("runMarketResearch — honest degradation", () => {
  it("returns the honest unconfigured status without any hits when no provider is set", async () => {
    const outcome = await runMarketResearch(idea, {});
    expect(outcome.status).toBe("unconfigured");
    if (outcome.status === "unconfigured") {
      expect(outcome.message).toContain("فعال نشده");
      expect(outcome.message).not.toContain("SEARCH_API");
    }
  });

  it("aggregates four intents, dedupes and computes real stats when the provider works", async () => {
    // A DIFFERENT real response per query — the fetch URL carries the query
    // and the last path segment picks the response index.
    const responses = Array.from({ length: 8 }, (_, i) => ({
      web: {
        results: [
          {
            title: `نتیجهٔ واقعی ${i}`,
            url: `https://example.com/${i}`,
            description: `گزارش 2026-0${(i % 9) + 1}-01`,
            age: "3 months ago",
          },
          // The same page in EVERY response → must collapse to one hit.
          { title: "تکراری واقعی", url: "https://example.com/dup", description: "" },
        ],
      },
    }));
    const seen = new Map<string, number>();
    const fetchImpl = (async (input: string | URL | Request) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      const q = decodeURIComponent(new URL(url).searchParams.get("q") ?? "");
      // Each UNIQUE query gets its own response slot, in first-seen order —
      // the 8 built queries are distinct, so indices cover 0..7.
      if (!seen.has(q)) seen.set(q, seen.size);
      const idx = Math.min(7, seen.get(q) ?? 0);
      return new Response(JSON.stringify(responses[idx]), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }) as typeof fetch;
    const outcome = await runMarketResearch(idea, { SEARCH_API_BASE: "https://api.example.test", SEARCH_API_KEY: "k" }, fetchImpl, NOW);
    expect(outcome.status).toBe("ok");
    if (outcome.status !== "ok") return;
    // 8 queries × 2 hits = 16 raw; the dup appears 8× → collapses to 1.
    expect(outcome.stats.queriesRun).toBe(8);
    expect(outcome.stats.rawHits).toBe(16);
    expect(outcome.stats.hitsAfterDedupe).toBe(9);
    expect(outcome.stats.duplicatesDropped).toBe(7);
    expect(outcome.hits.every((h) => /^https?:\/\//.test(h.url))).toBe(true);
    // The 8 dated hits are FRESH via the provider signal; the undated dup
    // stays honestly UNKNOWN (never inherits a date it does not have).
    const dated = outcome.hits.filter((h) => h.url !== "https://example.com/dup");
    expect(dated.length).toBe(8);
    expect(dated.every((h) => h.freshness === "FRESH" && h.dateBasis === "provider_age")).toBe(true);
    const dup = outcome.hits.find((h) => h.url === "https://example.com/dup");
    expect(dup?.freshness).toBe("UNKNOWN");
    expect(dup?.dateBasis).toBeUndefined();
  });

  it("degrades to the honest error status when every query fails", async () => {
    const fetchImpl = (async () => new Response("boom", { status: 500 })) as typeof fetch;
    const outcome = await runMarketResearch(
      idea,
      { SEARCH_API_BASE: "https://api.example.test", SEARCH_API_KEY: "k" },
      fetchImpl
    );
    expect(outcome.status).toBe("error");
    if (outcome.status === "error") {
      expect(outcome.message).toContain("پاسخ معتبر نداد");
    }
  });
});

describe("vocabulary contract", () => {
  it("exposes the four intents and four freshness levels with Persian labels", () => {
    expect(RESEARCH_INTENTS).toEqual(["competitors", "pricing", "market_size", "channels"]);
    expect(RESEARCH_FRESHNESSES).toEqual(["FRESH", "AGING", "STALE", "UNKNOWN"]);
    for (const i of RESEARCH_INTENTS) expect(RESEARCH_INTENT_LABELS[i].length).toBeGreaterThan(1);
    for (const f of RESEARCH_FRESHNESSES) expect(RESEARCH_FRESHNESS_LABELS[f].length).toBeGreaterThan(1);
  });
});

describe("wave #55 — Persian digit normalization", () => {
  it("maps Persian ۰-۹ and Arabic-Indic ٠-٩ to ASCII digits", () => {
    expect(normalizePersianDigits("۱۴۰۳/۰۵/۱۲")).toBe("1403/05/12");
    expect(normalizePersianDigits("٠٣ روز")).toBe("03 روز");
    expect(normalizePersianDigits("متن 2026 بدون تغییر")).toBe("متن 2026 بدون تغییر");
    expect(normalizePersianDigits("")).toBe("");
  });
});

describe("wave #55 — Jalali→Gregorian conversion (deterministic, independently verified)", () => {
  it("converts exactly on 15 anchor pairs verified against jdatetime", () => {
    const anchors: Array<[[number, number, number], [number, number, number]]> = [
      [[1403, 1, 1], [2024, 3, 20]],
      [[1404, 1, 1], [2025, 3, 21]],
      [[1402, 1, 1], [2023, 3, 21]],
      [[1403, 12, 30], [2025, 3, 20]], // 1403 is a leap year — Esfand 30 exists
      [[1402, 12, 29], [2024, 3, 19]],
      [[1400, 1, 1], [2021, 3, 21]],
      [[1403, 10, 11], [2024, 12, 31]],
      [[1450, 1, 1], [2071, 3, 21]],
      [[1350, 7, 15], [1971, 10, 7]],
      [[1420, 5, 20], [2041, 8, 10]],
      [[1405, 1, 15], [2026, 4, 4]],
      [[1405, 3, 10], [2026, 5, 31]],
      [[1405, 12, 20], [2027, 3, 11]],
      [[1404, 7, 1], [2025, 9, 23]],
      [[1403, 5, 12], [2024, 8, 2]],
    ];
    for (const [[jy, jm, jd], [gy, gm, gd]] of anchors) {
      expect(jalaliToGregorian(jy, jm, jd)).toEqual({ gy, gm, gd });
    }
  });

  it("knows its leap years (33-year cycle)", () => {
    for (const leap of [1387, 1391, 1395, 1399, 1403, 1408]) expect(isJalaliLeap(leap)).toBe(true);
    for (const common of [1386, 1394, 1398, 1402, 1404]) expect(isJalaliLeap(common)).toBe(false);
  });

  it("rejects impossible Jalali dates instead of correcting them", () => {
    expect(jalaliToGregorian(1402, 12, 30)).toBeNull(); // 1402 is common — no Esfand 30
    expect(jalaliToGregorian(1403, 13, 1)).toBeNull(); // month 13
    expect(jalaliToGregorian(1403, 0, 10)).toBeNull(); // month 0
    expect(jalaliToGregorian(1403, 1, 0)).toBeNull(); // day 0
    expect(jalaliToGregorian(1403, 6, 32)).toBeNull(); // spring months cap at 31
    expect(jalaliToGregorian(1403, 7, 31)).toBeNull(); // autumn months cap at 30
    expect(jalaliToGregorian(1403, 12, 31)).toBeNull(); // even a leap year caps at 30
    expect(jalaliToGregorian(1177, 1, 1)).toBeNull(); // below the honest domain
    expect(jalaliToGregorian(1634, 1, 1)).toBeNull(); // above the honest domain
  });

  it("rejects non-integer input", () => {
    expect(jalaliToGregorian(1403.5, 1, 1)).toBeNull();
    expect(jalaliToGregorian(1403, 1, Number.NaN)).toBeNull();
  });
});

describe("wave #55 — Persian relative ages on the provider signal", () => {
  const base = (): ResearchHit => ({
    title: "نتیجهٔ واقعی جست‌وجو",
    url: "https://example.com/post",
    snippet: "خلاصهٔ نتیجه",
    domain: "example.com",
    intent: "competitors",
    freshness: "UNKNOWN",
  });

  it("parses «۳ روز پیش» as FRESH with the provider_age basis", () => {
    const hit = base();
    classifyFreshness(hit, "۳ روز پیش", NOW);
    expect(hit.freshness).toBe("FRESH");
    expect(hit.dateBasis).toBe("provider_age");
    expect(hit.publishedAt).toBe("2026-12-08");
  });

  it("parses Persian word numbers and the «قبل از» variant", () => {
    const hitMonth = base();
    classifyFreshness(hitMonth, "یک ماه پیش", NOW);
    expect(hitMonth.freshness).toBe("FRESH");
    expect(hitMonth.publishedAt).toBe("2026-11-11");
    const hitEight = base();
    classifyFreshness(hitEight, "۸ ماه پیش", NOW);
    expect(hitEight.freshness).toBe("AGING");
    const hitBefore = base();
    classifyFreshness(hitBefore, "قبل از ۲ سال پیش", NOW);
    expect(hitBefore.freshness).toBe("STALE");
    const hitGhabl = base();
    classifyFreshness(hitGhabl, "۲ سال قبل", NOW);
    expect(hitGhabl.freshness).toBe("STALE");
  });

  it("parses «امروز» and «دیروز» as explicit one-day signals", () => {
    const today = base();
    classifyFreshness(today, "امروز", NOW);
    expect(today.freshness).toBe("FRESH");
    expect(today.publishedAt).toBe("2026-12-11");
    const yesterday = base();
    classifyFreshness(yesterday, "دیروز", NOW);
    expect(yesterday.freshness).toBe("FRESH");
    expect(yesterday.publishedAt).toBe("2026-12-10");
  });

  it("keeps vague Persian phrases UNKNOWN — only fully-formed ages parse", () => {
    for (const vague of ["خیلی وقت پیش", "چند وقت پیشتر", "سال‌ها پیش", "به‌روزرسانی شد"]) {
      expect(parseProviderAge(vague, NOW)).toBeNull();
      const hit = base();
      classifyFreshness(hit, vague, NOW);
      expect(hit.freshness).toBe("UNKNOWN");
      expect(hit.dateBasis).toBeUndefined();
    }
  });
});

describe("wave #55 — Jalali content dates inside the result text", () => {
  const base = (): ResearchHit => ({
    title: "نتیجهٔ واقعی جست‌وجو",
    url: "https://example.com/post",
    snippet: "خلاصهٔ نتیجه",
    domain: "example.com",
    intent: "competitors",
    freshness: "UNKNOWN",
  });

  it("classifies «۱۴۰۳/۰۵/۱۲» (2024-08-02) as STALE with the content_date basis", () => {
    const hit = { ...base(), snippet: "گزارش بازار در تاریخ ۱۴۰۳/۰۵/۱۲ منتشر شد" };
    classifyFreshness(hit, undefined, NOW);
    expect(hit.freshness).toBe("STALE");
    expect(hit.dateBasis).toBe("content_date");
    expect(hit.publishedAt).toBe("2024-08-02");
  });

  it("classifies a recent Jalali date with Latin digits and single-digit month", () => {
    const hit = { ...base(), snippet: "گزارش 1405/1/15 به‌روزرسانی شد" }; // → 2026-04-04
    classifyFreshness(hit, undefined, NOW);
    expect(hit.freshness).toBe("AGING");
    expect(hit.dateBasis).toBe("content_date");
    expect(hit.publishedAt).toBe("2026-04-04");
  });

  it("treats a future Jalali date as malformed — UNKNOWN freshness, explicit date still shown", () => {
    const hit = { ...base(), snippet: "پیش‌بینی بازار تا ۱۴۰۵/۱۲/۲۰" }; // → 2027-03-11
    classifyFreshness(hit, undefined, NOW);
    expect(hit.freshness).toBe("UNKNOWN");
    expect(hit.dateBasis).toBe("content_date");
    expect(hit.publishedAt).toBe("2027-03-11");
  });

  it("never converts an impossible Jalali date in text — stays UNKNOWN with no date", () => {
    const hit = { ...base(), snippet: "تاریخ گزارش ۱۴۰۲/۱۲/۳۰ (روز ناموجود)" };
    classifyFreshness(hit, undefined, NOW);
    expect(hit.freshness).toBe("UNKNOWN");
    expect(hit.dateBasis).toBeUndefined();
    expect(hit.publishedAt).toBeUndefined();
  });

  it("prefers the provider's age over a content date, and Gregorian over Jalali when both are written", () => {
    const provider = base();
    classifyFreshness(provider, "2 weeks ago", NOW);
    expect(provider.dateBasis).toBe("provider_age");
    const both = { ...base(), snippet: "گزارش 2025/03/10 و تاریخ ۱۴۰۳/۰۵/۱۲" };
    classifyFreshness(both, undefined, NOW);
    expect(both.publishedAt).toBe("2025-03-10"); // deterministic first-match order
  });
});

describe("wave #55 — end-to-end: a Persian-speaking provider produces fresh, dated hits", () => {
  it("runs market research where every hit carries a Persian relative age", async () => {
    const seen = new Map<string, number>();
    const fetchImpl = (async (input: string | URL | Request) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      const q = decodeURIComponent(new URL(url).searchParams.get("q") ?? "");
      if (!seen.has(q)) seen.set(q, seen.size);
      const i = seen.get(q) ?? 0;
      return new Response(
        JSON.stringify({
          web: {
            results: [
              {
                title: `نتیجهٔ فارسی ${i}`,
                url: `https://example.com/fa/${i}`,
                description: "تحلیل بازار",
                age: "۳ روز پیش",
              },
            ],
          },
        }),
        { status: 200, headers: { "content-type": "application/json" } }
      );
    }) as typeof fetch;
    const outcome = await runMarketResearch(
      idea,
      { SEARCH_API_BASE: "https://api.example.test", SEARCH_API_KEY: "k" },
      fetchImpl,
      NOW
    );
    expect(outcome.status).toBe("ok");
    if (outcome.status !== "ok") return;
    expect(outcome.stats.rawHits).toBe(8);
    expect(outcome.stats.byFreshness.FRESH).toBe(8);
    expect(outcome.stats.byFreshness.UNKNOWN).toBe(0);
    expect(outcome.hits.every((h) => h.freshness === "FRESH" && h.dateBasis === "provider_age")).toBe(true);
    expect(outcome.hits.every((h) => h.publishedAt === "2026-12-08")).toBe(true);
  });
});
