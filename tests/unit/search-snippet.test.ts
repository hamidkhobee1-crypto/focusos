/**
 * Unit — wave #88: «فیلترهای پیشنهادی هوشمند + جست‌وجوی داخل متن با
 * هایلایت» — the pure, client-safe layer of the extended global search:
 *
 *   1. findMatchIndex — the ONE match-finder: exact Persian substring (the
 *      documented SQLite connector semantics) + the same ASCII
 *      case-insensitive fallback LIKE has; regex specials always literal.
 *   2. buildSnippet — REAL windowed excerpts: ellipses only where text was
 *      cut, whitespace collapsed, honestly null when the query is absent,
 *      bounded geometry (2 ellipses + 2*radius + the query).
 *   3. highlightParts — the palette's highlight input: literal/matched
 *      split with the SAME semantics, every occurrence marked, byte-identical
 *      rejoin, untouched for an empty query.
 *   4. buildSuggestions — the smart suggested filters: real counts only,
 *      ordered desc with STABLE ties (family order wins, the «در متن» chip
 *      is appended last), capped at SEARCH_SUGGESTION_CAP.
 *   5. Palette + service pins — the chips, the view filter and the <mark>
 *      highlight are really rendered; every wave-#87 honesty pin survives.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  buildSnippet,
  buildSuggestions,
  findMatchIndex,
  highlightParts,
  SEARCH_BODY_CHIP_LABEL,
  SEARCH_SUGGESTION_CAP,
  SEARCH_SNIPPET_RADIUS,
  SEARCH_TYPE_LABELS,
  SEARCH_TYPE_ORDER,
  type SearchType,
} from "@/lib/search-contract";

const ROOT = resolve(__dirname, "../..");

const zeroCounts = (): Record<SearchType, number> => ({
  idea: 0,
  project: 0,
  task: 0,
  risk: 0,
  decision: 0,
  evidence: 0,
  attempt: 0,
  pause: 0,
  opportunity: 0,
  transaction: 0,
});

describe("wave #88 — findMatchIndex (the ONE match-finder)", () => {
  it("finds exact Persian substrings in the middle of real text", () => {
    expect(findMatchIndex("پروژهٔ کپسول‌نگار آزمایشی", "کپسول‌نگار")).toBeGreaterThan(0);
    expect(findMatchIndex("ساده", "ساده")).toBe(0);
  });

  it("folds ASCII case exactly like SQLite's LIKE does", () => {
    expect(findMatchIndex("Project Alpha Plan", "alpha plan")).toBeGreaterThan(0);
    expect(findMatchIndex("TODO LIST", "todo")).toBe(0);
  });

  it("returns -1 when absent and treats regex specials literally", () => {
    expect(findMatchIndex("هیچ چیز مرتبط", "نعناع")).toBe(-1);
    expect(findMatchIndex("قیمت (تومان) نهایی", "(تومان")).toBeGreaterThan(0);
    expect(findMatchIndex("a.b.c", "a.b")).toBe(0);
    expect(findMatchIndex("", "x")).toBe(-1);
    expect(findMatchIndex("متن", "")).toBe(-1);
  });
});

describe("wave #88 — buildSnippet (the real in-text excerpt)", () => {
  it("windows a middle match with BOTH ellipses and stays bounded", () => {
    const filler = "کلمهٔ پُرکنندهٔ طولانی ";
    const text = `${filler.repeat(8)}واژه‌یاب${filler.repeat(8)}`;
    const s = buildSnippet(text, "واژه‌یاب");
    expect(s).not.toBeNull();
    expect(s!.startsWith("…")).toBe(true);
    expect(s!.endsWith("…")).toBe(true);
    expect(s!.includes("واژه‌یاب")).toBe(true);
    // Bounded geometry: 2 ellipses + 2*radius + the whole query.
    expect(s!.length).toBeLessThanOrEqual(2 + 2 * SEARCH_SNIPPET_RADIUS + "واژه‌یاب".length);
  });

  it("no leading ellipsis at the start of text, none trailing at the end", () => {
    const s1 = buildSnippet(`واژه‌یاب ${"بقیهٔ متن طولانی ".repeat(12)}`, "واژه‌یاب");
    expect(s1).not.toBeNull();
    expect(s1!.startsWith("…")).toBe(false);
    expect(s1!.endsWith("…")).toBe(true);

    const s2 = buildSnippet(`${"مقدمهٔ طولانی ".repeat(12)}واژه‌یاب`, "واژه‌یاب");
    expect(s2).not.toBeNull();
    expect(s2!.startsWith("…")).toBe(true);
    expect(s2!.endsWith("…")).toBe(false);

    // Fully visible text — the real text, no ellipsis at all.
    expect(buildSnippet("متن با واژه‌یاب", "واژه‌یاب")).toBe("متن با واژه‌یاب");
  });

  it("collapses whitespace and always keeps the query inside the window", () => {
    const s = buildSnippet(
      "خط اول\nخط دوم با هدف جست‌وجو در دل متن",
      "هدف",
    );
    expect(s).not.toBeNull();
    expect(s!.includes("\n")).toBe(false);
    expect(s!.includes("هدف")).toBe(true);
  });

  it("is honestly null when the query does not occur", () => {
    expect(buildSnippet("متن بی‌ربط", "نعناع")).toBeNull();
    expect(buildSnippet("", "نعناع")).toBeNull();
    expect(buildSnippet("متن", "")).toBeNull();
  });

  it("matches ASCII case-insensitively like the server promised", () => {
    expect(buildSnippet("Project Alpha Plan", "alpha")).toBe("Project Alpha Plan");
  });
});

describe("wave #88 — highlightParts (the palette highlighter)", () => {
  it("splits into literal and matched parts preserving order and content", () => {
    const parts = highlightParts("وظیفهٔ کپسول‌نگار فاز یک", "کپسول‌نگار");
    expect(parts).toHaveLength(3);
    expect(parts[0]).toEqual({ text: "وظیفهٔ ", match: false });
    expect(parts[1]).toEqual({ text: "کپسول‌نگار", match: true });
    expect(parts[2]).toEqual({ text: " فاز یک", match: false });
  });

  it("highlights EVERY occurrence, ASCII case-insensitively", () => {
    const parts = highlightParts("Alpha alpha ALPHA", "alpha");
    expect(parts.filter((p) => p.match)).toHaveLength(3);
    expect(parts.map((p) => p.text).join("")).toBe("Alpha alpha ALPHA");
  });

  it("treats regex specials literally — a query is text, never a pattern", () => {
    const parts = highlightParts("قیمت (تومان) نهایی", "(تومان)");
    expect(parts.some((p) => p.match && p.text === "(تومان)")).toBe(true);
  });

  it("renders untouched for an empty query and rejoins byte-identical", () => {
    expect(highlightParts("متن", "")).toEqual([{ text: "متن", match: false }]);
    for (const text of ["وظیفهٔ کپسول‌نگار", "Alpha Alpha", ""]) {
      const parts = highlightParts(text, "کپسول");
      expect(parts.map((p) => p.text).join("")).toBe(text);
    }
  });
});

describe("wave #88 — buildSuggestions (the smart suggested filters)", () => {
  it("suggests one chip per family with real hits, ordered by count desc", () => {
    const counts = zeroCounts();
    counts.idea = 3;
    counts.task = 1;
    const chips = buildSuggestions(counts, 0);
    expect(chips).toEqual([
      { kind: "family", type: "idea", label: SEARCH_TYPE_LABELS.idea, count: 3 },
      { kind: "family", type: "task", label: SEARCH_TYPE_LABELS.task, count: 1 },
    ]);
  });

  it("adds the «در متن» chip only when body-only matches exist — sorted by its real count", () => {
    const counts = zeroCounts();
    counts.idea = 1;
    const chips = buildSuggestions(counts, 4);
    expect(chips[0]).toEqual({
      kind: "body",
      type: null,
      label: SEARCH_BODY_CHIP_LABEL,
      count: 4,
    });
    expect(chips[1]).toEqual({
      kind: "family",
      type: "idea",
      label: SEARCH_TYPE_LABELS.idea,
      count: 1,
    });

    const none = buildSuggestions(counts, 0);
    expect(none.every((c) => c.kind === "family")).toBe(true);
  });

  it("keeps ties stable in family order (the body chip is appended last) and caps at 5", () => {
    const counts = zeroCounts();
    for (const t of SEARCH_TYPE_ORDER) counts[t] = 1;
    const chips = buildSuggestions(counts, 1);
    expect(SEARCH_SUGGESTION_CAP).toBe(5);
    expect(chips).toHaveLength(SEARCH_SUGGESTION_CAP);
    // Stable ties: the first families in SEARCH_TYPE_ORDER win the cap and
    // the body chip — appended last on the same count — is honestly dropped.
    expect(chips.every((c) => c.kind === "family")).toBe(true);
    expect(chips.map((c) => c.type)).toEqual([...SEARCH_TYPE_ORDER].slice(0, 5));
  });

  it("suggests nothing when there is nothing real", () => {
    expect(buildSuggestions(zeroCounts(), 0)).toEqual([]);
  });
});

describe("wave #88 — palette + service pins", () => {
  it("the palette really renders the chips, the view filter and the highlight", () => {
    const palette = readFileSync(resolve(ROOT, "src/components/shared/command-palette.tsx"), "utf8");
    expect(palette).toContain("FilterChip");
    expect(palette).toContain('aria-label="فیلترهای پیشنهادی نتایج"');
    expect(palette).toContain('label="همه"');
    // Wave #89 — the highlighter and the chip moved to shared modules; the
    // palette still paints the same <mark> through the shared Highlighted.
    expect(palette).toContain('from "@/components/shared/search-highlight"');
    expect(palette).toContain('from "@/components/shared/search-chips"');
    expect(palette).toContain("hit.snippet");
    expect(palette).toContain("search.suggestions");
    expect(palette).toContain("setActiveFilter(null)");
    // Wave-#87 honesty pins survive unchanged.
    expect(palette).toContain("/api/search");
    expect(palette).toContain("go(hit.href)");
    expect(palette).toContain("shouldFilter={false}");
    expect(palette).toContain("SEARCH_MIN_QUERY");
    expect(palette).toContain("go(`/projects/${p.id}`)");
    // Wave 0.41.0 refines this pin (not silently): the ONLY go("/projects")
    // left in the file is the count-disclosure item (project-full-list-
    // disclosure), rendered only when the seed list actually cuts.
    expect(palette.split('onSelect={() => go("/projects")}').length - 1).toBe(1);
    const bareIdx = palette.indexOf('onSelect={() => go("/projects")}');
    expect(palette.slice(Math.max(0, bareIdx - 600), bareIdx)).toContain("project-full-list-disclosure");
  });

  it("wave #89 — the «در متن» chip REDIRECTS to the dedicated page; the palette never narrows by body", () => {
    const palette = readFileSync(resolve(ROOT, "src/components/shared/command-palette.tsx"), "utf8");
    // The navigational chip builds the URL with the ONE shared builder.
    expect(palette).toContain("searchPageHref(search.q, true)");
    expect(palette).toContain("navigates");
    // The old body view-narrowing is gone — the body scope lives on the page.
    expect(palette).not.toContain('h.matchField === "body"');
    expect(palette).not.toContain('{ kind: "body" }');
  });

  it("the service derives matchField/snippet/bodyMatchCount from the SAME real read", () => {
    const service = readFileSync(resolve(ROOT, "src/modules/search/service.ts"), "utf8");
    expect(service).toContain("buildSnippet");
    expect(service).toContain("buildSuggestions");
    expect(service).toContain("findMatchIndex");
    expect(service).toContain("bodyMatchCount");
    // Still the wave-#87 honest service: userId-scoped, capped, no AI.
    const scoped = (service.match(/userId/g) || []).length;
    expect(scoped).toBeGreaterThanOrEqual(10);
    expect(service).toContain("SEARCH_FAMILY_CAP");
    expect(service).not.toContain("openai");
    expect(service).not.toContain("chat");
  });
});
