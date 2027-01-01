/**
 * Unit — wave #87: the global search contract — the pure, client-safe
 * layer shared by the server service and the ⌘K palette:
 *   - the ten families are complete, unique, Persian-labelled and ordered;
 *   - every family's deep link is a REAL wave-#86 merged-tab route;
 *   - groupSearchHits filters empty families and keeps the stable order;
 *   - the palette pins: it consumes /api/search, renders the server-built
 *     href, disables cmdk's own filter (authoritative server results must
 *     never be hidden client-side) and deep-links projects to their real
 *     detail page.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  groupSearchHits,
  SEARCH_FAMILY_CAP,
  SEARCH_MIN_QUERY,
  SEARCH_TYPE_HREFS,
  SEARCH_TYPE_LABELS,
  SEARCH_TYPE_ORDER,
  type SearchHit,
} from "@/lib/search-contract";

const ROOT = resolve(__dirname, "../..");

describe("wave #87 — search contract", () => {
  it("the family list is complete, unique and Persian-labelled", () => {
    expect(SEARCH_TYPE_ORDER).toHaveLength(10);
    expect(new Set(SEARCH_TYPE_ORDER).size).toBe(10);
    expect(Object.keys(SEARCH_TYPE_LABELS).sort()).toEqual([...SEARCH_TYPE_ORDER].sort());
    for (const t of SEARCH_TYPE_ORDER) {
      expect(SEARCH_TYPE_LABELS[t].length).toBeGreaterThan(0);
      expect(SEARCH_TYPE_LABELS[t]).toMatch(/[\u0600-\u06FF]/);
    }
  });

  it("every family deep-links to a REAL route (wave-#86 merged tabs)", () => {
    const expected: Record<string, string> = {
      idea: "/ideas",
      project: "/projects",
      task: "/tasks",
      risk: "/risks",
      decision: "/risks?tab=decisions",
      evidence: "/risks?tab=evidence",
      attempt: "/adaptive",
      pause: "/adaptive?tab=pauses",
      opportunity: "/finance?tab=opportunities",
      transaction: "/finance",
    };
    expect(Object.keys(SEARCH_TYPE_HREFS).sort()).toEqual(Object.keys(expected).sort());
    for (const [type, href] of Object.entries(expected)) {
      expect(SEARCH_TYPE_HREFS[type as keyof typeof SEARCH_TYPE_HREFS]).toBe(href);
      expect(href.startsWith("/")).toBe(true);
    }
  });

  it("the caps match the documented contract", () => {
    expect(SEARCH_FAMILY_CAP).toBe(5);
    expect(SEARCH_MIN_QUERY).toBe(2);
  });

  it("groupSearchHits filters empty families and keeps the stable order", () => {
    // Wave #88 shape: every fixture carries the real matchField/snippet pair.
    const hits: SearchHit[] = [
      { type: "transaction", id: "t1", title: "هزینهٔ تبلیغات", subtitle: "تبلیغات", href: "/finance", matchField: "title", snippet: null },
      { type: "idea", id: "i1", title: "ایدهٔ اول", subtitle: null, href: "/ideas?q=x", matchField: "title", snippet: null },
      { type: "task", id: "k1", title: "وظیفهٔ اول", subtitle: null, href: "/tasks", matchField: "body", snippet: "…شرحی با واژهٔ اول در متن…" },
      { type: "idea", id: "i2", title: "ایدهٔ دوم", subtitle: null, href: "/ideas?q=y", matchField: "title", snippet: null },
    ];
    const groups = groupSearchHits(hits);
    expect(groups.map((g) => g.type)).toEqual(["idea", "task", "transaction"]);
    expect(groups[0].label).toBe("ایده‌ها");
    expect(groups[0].hits).toHaveLength(2);
    expect(groups.find((g) => g.type === "risk")).toBeUndefined();
  });

  it("groupSearchHits on an empty result set is honestly empty", () => {
    expect(groupSearchHits([])).toEqual([]);
  });

  it("palette pins — real endpoint, server hrefs, no client-side hiding, real project deep links", () => {
    const palette = readFileSync(resolve(ROOT, "src/components/shared/command-palette.tsx"), "utf8");
    expect(palette).toContain("/api/search");
    expect(palette).toContain("go(hit.href)");
    expect(palette).toContain("shouldFilter={false}");
    expect(palette).toContain("go(`/projects/${p.id}`)");
    // Wave 0.41.0 refines this pin (not silently): project ITEMS still
    // deep-link to /projects/{id} — the lazy bare-list shortcut stays banned
    // for them — and the ONLY go("/projects") in the file belongs to the
    // 0.41.0 count-disclosure item, which renders only when the seed list
    // actually cuts something.
    expect(palette.split('onSelect={() => go("/projects")}').length - 1).toBe(1);
    const bareIdx = palette.indexOf('onSelect={() => go("/projects")}');
    expect(palette.slice(Math.max(0, bareIdx - 600), bareIdx)).toContain("project-full-list-disclosure");
    expect(palette).toContain("projects.length > PROJECT_SEED_COUNT");
    expect(palette).toContain("SEARCH_MIN_QUERY");

    // The primitive really forwards shouldFilter to cmdk's Command.
    const primitive = readFileSync(resolve(ROOT, "src/components/ui/command.tsx"), "utf8");
    expect(primitive).toContain("shouldFilter={shouldFilter}");
    expect(primitive).toContain("shouldFilter?: boolean");
  });

  it("service pins — userId-scoped families, capped takes, real-field subtitles", () => {
    const service = readFileSync(resolve(ROOT, "src/modules/search/service.ts"), "utf8");
    // Every family query carries the owner's scope — no shared memory.
    const scoped = (service.match(/userId/g) || []).length;
    expect(scoped).toBeGreaterThanOrEqual(10);
    expect(service).toContain("SEARCH_FAMILY_CAP");
    // No AI in this path — nothing to stage, the ledger itself is the truth.
    expect(service).not.toContain("openai");
    expect(service).not.toContain("chat");
  });
});
