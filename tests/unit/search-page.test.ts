/**
 * Unit — wave #89: «صفحهٔ اختصاصی نتایج جست‌وجو» — the «در متن» chip no
 * longer narrows the tiny palette view: it REDIRECTS to /search?q=…&in=body,
 * a real protected page that renders the SAME one /api/search read with
 * full room. This file pins the pure URL contract and the wiring of all
 * four layers so they can never drift apart:
 *
 *   1. searchPageHref — the ONE URL builder: /search?q=<encoded>, &in=body
 *      only when the body scope is requested; a Persian query survives the
 *      URL round-trip byte-identical.
 *   2. The palette — navigational «در متن» chip via the shared builder.
 *   3. The page + section — the SAME /api/search read, the shared <mark>
 *      highlighter, the shared icons, the shared chips, the honest empty
 *      and below-floor states, the «یافته در متن» badge and the full
 *      (never truncated) real snippet.
 *   4. The edge — /search is a PROTECTED_PREFIXES member: a redirect target
 *      must never leak its existence to an unauthenticated visitor.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  parseSearchFamilyParam,
  SEARCH_BODY_CHIP_LABEL,
  SEARCH_BODY_HIT_BADGE,
  SEARCH_IN_BODY_PARAM_VALUE,
  SEARCH_PAGE_FAMILY_PARAM,
  SEARCH_PAGE_IN_PARAM,
  SEARCH_PAGE_PATH,
  SEARCH_TYPE_ORDER,
  searchPageHref,
} from "@/lib/search-contract";

const ROOT = resolve(__dirname, "../..");

const source = (rel: string) => readFileSync(resolve(ROOT, rel), "utf8");

describe("wave #89 — searchPageHref (the ONE URL builder)", () => {
  it("builds /search?q=<encoded> and appends &in=body only for the body scope", () => {
    expect(SEARCH_PAGE_PATH).toBe("/search");
    expect(SEARCH_PAGE_IN_PARAM).toBe("in");
    expect(SEARCH_IN_BODY_PARAM_VALUE).toBe("body");

    const all = searchPageHref("کپسول‌نگار", false);
    expect(all.startsWith("/search?q=")).toBe(true);
    expect(all).not.toContain("in=body");

    const body = searchPageHref("کپسول‌نگار", true);
    expect(body).toBe(`${all}&in=body`);
  });

  it("encodeURIComponent round-trips Persian and special-char queries byte-identical", () => {
    for (const q of ["کپسول‌نگار", "alpha plan", "قیمت (تومان)", "فروش &_discount=1", "a+b"]) {
      const href = searchPageHref(q, true);
      const params = new URLSearchParams(href.split("?")[1]);
      expect(params.get("q")).toBe(q);
      expect(params.get(SEARCH_PAGE_IN_PARAM)).toBe(SEARCH_IN_BODY_PARAM_VALUE);
    }
  });
});

describe("wave #89 push — the family param joins the ONE URL builder", () => {
  it("appends &family=<type> only in the all-scope — never together with in=body", () => {
    expect(SEARCH_PAGE_FAMILY_PARAM).toBe("family");
    const filtered = searchPageHref("کپسول‌نگار", false, "task");
    expect(filtered).toContain("&family=task");
    // The body view crosses families by design — the builder must not
    // promise a family the page honestly ignores.
    const bodyScoped = searchPageHref("کپسول‌نگار", true, "task");
    expect(bodyScoped).toContain("in=body");
    expect(bodyScoped).not.toContain("family=");
    // The two-arg calls of the palette keep their exact previous shape.
    expect(searchPageHref("کپسول‌نگار", false)).not.toContain("family=");
    expect(searchPageHref("کپسول‌نگار", true)).toBe(
      `${searchPageHref("کپسول‌نگار", false)}&in=body`,
    );
  });

  it("the family value survives the URL round-trip and reads back exactly", () => {
    const href = searchPageHref("فروش", false, "opportunity");
    const params = new URLSearchParams(href.split("?")[1]);
    expect(params.get(SEARCH_PAGE_FAMILY_PARAM)).toBe("opportunity");
    expect(parseSearchFamilyParam(params.get(SEARCH_PAGE_FAMILY_PARAM) ?? undefined)).toBe(
      "opportunity",
    );
  });

  it("parseSearchFamilyParam is honest: only real families pass, everything else is null", () => {
    for (const t of SEARCH_TYPE_ORDER) {
      expect(parseSearchFamilyParam(t)).toBe(t);
    }
    expect(parseSearchFamilyParam(undefined)).toBe(null);
    expect(parseSearchFamilyParam("")).toBe(null);
    // Stale, hand-edited or case-swapped values are never a guessed family.
    expect(parseSearchFamilyParam("familia")).toBe(null);
    expect(parseSearchFamilyParam("Task")).toBe(null);
    expect(parseSearchFamilyParam("user")).toBe(null);
  });

  it("the page parses the family param through the ONE parser and hands it to the section", () => {
    const page = source("src/app/(dashboard)/search/page.tsx");
    expect(page).toContain("parseSearchFamilyParam");
    expect(page).toContain("family={family}");
  });

  it("the section's view state is URL-native — chip clicks write the URL, no local filter state", () => {
    const section = source("src/app/(dashboard)/search/sections/search-results-section.tsx");
    // Every chip click goes through the ONE builder with a scroll-safe replace.
    expect(section).toContain("router.replace(searchPageHref(q");
    expect(section).toContain("useRouter");
    expect(section).toContain("{ scroll: false }");
    // NO local filter state left to drift from the address bar.
    expect(section).not.toContain('useState<"all" | "body">');
    expect(section).not.toContain("useState<SearchType | null>");
    // The body scope still filters by matchField and hides the family chips.
    expect(section).toContain('h.matchField === "body"');
    expect(section).toContain('scope === "all"');
  });
});

describe("wave #89 — the palette redirects, the page renders", () => {
  it("the «در متن» chip goes through the ONE shared builder (no drift, no hand-built URL)", () => {
    const palette = source("src/components/shared/command-palette.tsx");
    expect(palette).toContain("searchPageHref(search.q, true)");
    expect(palette).not.toContain('"/search?');
    // The shared modules are really shared — one implementation each.
    expect(palette).toContain('SEARCH_TYPE_ICONS } from "@/components/shared/search-type-icons"');
    expect(palette).toContain('Highlighted } from "@/components/shared/search-highlight"');
    expect(palette).toContain('FilterChip } from "@/components/shared/search-chips"');
  });

  it("the page reads q + the body scope from the URL and hands them to the section", () => {
    const page = source("src/app/(dashboard)/search/page.tsx");
    expect(page).toContain("searchParams");
    expect(page).toContain("SEARCH_IN_BODY_PARAM_VALUE");
    expect(page).toContain("SearchResultsSection");
    // The wave-#54 heading contract is documented where the scan can see it.
    expect(page).toContain("PageHeader");
  });

  it("the section renders the SAME real read with full room and the same chips", () => {
    const section = source("src/app/(dashboard)/search/sections/search-results-section.tsx");
    // The one real API call — no second search endpoint, no client guessing.
    expect(section).toContain("/api/search");
    expect(section).toContain('voiceClip="search"');
    // Full snippets + the shared <mark> highlight — the reason the page exists.
    expect(section).toContain("hit.snippet");
    expect(section).toContain("<Highlighted");
    // Body-only hits are honestly badged; the body view filters by matchField.
    expect(section).toContain('hit.matchField === "body"');
    expect(section).toContain("SEARCH_BODY_HIT_BADGE");
    // The body scope keeps only hits a title scan would miss.
    expect(section).toContain('h.matchField === "body"');
    // The SAME smart chips as the palette, as local view filters.
    expect(section).toContain('label="همه"');
    expect(section).toContain("SEARCH_BODY_CHIP_LABEL");
    expect(section).toContain('aria-label="فیلترهای پیشنهادی نتایج"');
    expect(section).toContain("groupSearchHits");
    expect(section).toContain("SEARCH_TYPE_ICONS");
    // Honest boundaries: the 2-char floor, the honest empty, the retry.
    expect(section).toContain("SEARCH_MIN_QUERY");
    expect(section).toContain("نتیجه‌ای پیدا نشد");
    expect(section).toContain("تلاش دوباره");
    // Deep links stay the server-built REAL hrefs.
    expect(section).toContain("href={hit.href}");
  });
});

describe("wave #89 — shared search modules (one implementation everywhere)", () => {
  it("search-type-icons carries exactly one real icon per family", () => {
    const icons = source("src/components/shared/search-type-icons.ts");
    for (const t of SEARCH_TYPE_ORDER) {
      expect(icons).toContain(`${t}:`);
    }
    expect(icons).toContain("Record<SearchType, LucideIcon>");
  });

  it("search-highlight is the ONE <mark> painter over the pure highlightParts", () => {
    const highlighter = source("src/components/shared/search-highlight.tsx");
    expect(highlighter).toContain("highlightParts(");
    expect(highlighter).toContain("<mark");
  });

  it("search-chips keeps the chip a plain button — toggles press, navigators don't", () => {
    const chips = source("src/components/shared/search-chips.tsx");
    expect(chips).toContain('"aria-pressed"');
    expect(chips).toContain("navigates");
    expect(chips).toContain("ArrowLeft");
    expect(chips).toContain("formatFa(count)");
  });
});

describe("wave #89 — the edge protects the redirect target", () => {
  it("/search is a PROTECTED_PREFIXES member (no existence leak to visitors)", () => {
    const middleware = source("src/middleware.ts");
    expect(middleware).toContain('"/search"');
  });
});
