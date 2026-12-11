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
