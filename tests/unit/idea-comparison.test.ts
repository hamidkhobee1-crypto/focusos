/**
 * Unit tests — the idea comparison board (wave #56).
 * The builder must stay honest: unknown criteria never win, ties pick
 * nobody, bounds are enforced, and every number rendered is the stored one.
 */
import { describe, expect, it } from "vitest";
import {
  COMPARISON_MAX,
  COMPARISON_MIN,
  buildIdeaComparison,
  parseUnknownCriteria,
  type ComparisonIdeaInput,
} from "@/modules/ideas/comparison";
import { CRITERIA } from "@/modules/scoring/engine";

const CRIT_KEYS = CRITERIA.map((c) => c.key);

function makeIdea(overrides: Partial<ComparisonIdeaInput> & { id: string; title: string }): ComparisonIdeaInput {
  return {
    scores: Object.fromEntries(CRIT_KEYS.map((k) => [k, 60])) as ComparisonIdeaInput["scores"],
    unknownCriteria: [],
    finalScore: 60,
    attractiveness: 60,
    profileFit: 60,
    evidence: 40,
    ...overrides,
  };
}

describe("buildIdeaComparison — bounds", () => {
  it("returns null for fewer than 2 and more than 4 ideas", () => {
    const one = [makeIdea({ id: "a", title: "الف" })];
    expect(buildIdeaComparison(one)).toBeNull();
    const five = ["a", "b", "c", "d", "e"].map((id) => makeIdea({ id, title: id }));
    expect(buildIdeaComparison(five)).toBeNull();
    expect(COMPARISON_MIN).toBe(2);
    expect(COMPARISON_MAX).toBe(4);
  });

  it("returns null when duplicate ids shrink the selection below the minimum", () => {
    const input = [
      makeIdea({ id: "a", title: "الف" }),
      makeIdea({ id: "a", title: "الف تکراری" }),
      makeIdea({ id: "a", title: "الف تکراری دوم" }),
    ];
    expect(buildIdeaComparison(input)).toBeNull();
  });

  it("drops a duplicate id and keeps the first occurrence", () => {
    const input = [
      makeIdea({ id: "a", title: "اصلی" }),
      makeIdea({ id: "a", title: "تکراری" }),
      makeIdea({ id: "b", title: "دوم", finalScore: 70 }),
    ];
    const result = buildIdeaComparison(input);
    expect(result?.columns.map((c) => c.title)).toEqual(["اصلی", "دوم"]);
  });
});

describe("buildIdeaComparison — table shape", () => {
  it("renders 8 weighted criteria + 3 independent rows + the final row", () => {
    const result = buildIdeaComparison([
      makeIdea({ id: "a", title: "الف" }),
      makeIdea({ id: "b", title: "ب" }),
    ]);
    expect(result).not.toBeNull();
    expect(result?.rows).toHaveLength(11);
    const first = result?.rows[0];
    expect(first?.key).toBe("revenue");
    expect(first?.weight).toBe(20);
    expect(result?.rows.find((r) => r.key === "attractiveness")?.weight).toBe(0);
    expect(result?.finalRow.key).toBe("finalScore");
    expect(result?.rows.map((r) => r.key)).toEqual([
      ...CRIT_KEYS,
      "attractiveness",
      "profileFit",
      "evidence",
    ]);
  });

  it("preserves the caller's column order and exact stored values", () => {
    const a = makeIdea({ id: "a", title: "الف", finalScore: 78.5, evidence: 42.5 });
    const b = makeIdea({ id: "b", title: "ب", finalScore: 55.1 });
    const result = buildIdeaComparison([b, a]);
    expect(result?.columns.map((c) => c.id)).toEqual(["b", "a"]);
    const finalRow = result?.finalRow;
    expect(finalRow?.cells.map((c) => c.value)).toEqual([55.1, 78.5]);
    const evidenceRow = result?.rows.find((r) => r.key === "evidence");
    expect(evidenceRow?.cells[0]?.value).toBe(40);
    expect(evidenceRow?.cells[1]?.value).toBe(42.5);
  });
});

describe("buildIdeaComparison — honest best marks", () => {
  it("marks only the strict unique max of each row", () => {
    const a = makeIdea({ id: "a", title: "الف", scores: { ...makeIdea({ id: "a", title: "" }).scores, revenue: 80 } });
    const b = makeIdea({ id: "b", title: "ب", scores: { ...makeIdea({ id: "b", title: "" }).scores, revenue: 70 } });
    const result = buildIdeaComparison([a, b]);
    const revenueRow = result?.rows.find((r) => r.key === "revenue");
    expect(revenueRow?.cells.map((c) => c.best)).toEqual([true, false]);
    // Everything is 60 elsewhere → tie → no best mark anywhere else.
    const problemRow = result?.rows.find((r) => r.key === "problemIntensity");
    expect(problemRow?.cells.map((c) => c.best)).toEqual([false, false]);
  });

  it("an unknown criterion renders null, is flagged, and never wins — even with the highest stored number", () => {
    // Migrated v1 rows store the neutral 50, but sometimes rows store a real
    // number while unknownCriteria still flags it — either way: never a win.
    const a = makeIdea({
      id: "a",
      title: "الف",
      scores: { ...makeIdea({ id: "a", title: "" }).scores, problemIntensity: 90 },
      unknownCriteria: ["problemIntensity"],
    });
    const b = makeIdea({
      id: "b",
      title: "ب",
      scores: { ...makeIdea({ id: "b", title: "" }).scores, problemIntensity: 70 },
    });
    const result = buildIdeaComparison([a, b]);
    const row = result?.rows.find((r) => r.key === "problemIntensity");
    expect(row?.cells[0]).toMatchObject({ value: null, unknown: true, best: false });
    expect(row?.cells[1]).toMatchObject({ value: 70, unknown: false, best: true });
  });

  it("a fully-unknown row marks nothing", () => {
    const a = makeIdea({
      id: "a",
      title: "الف",
      unknownCriteria: ["competitiveEdge"],
      scores: { ...makeIdea({ id: "a", title: "" }).scores, competitiveEdge: 90 },
    });
    const b = makeIdea({
      id: "b",
      title: "ب",
      unknownCriteria: ["competitiveEdge"],
      scores: { ...makeIdea({ id: "b", title: "" }).scores, competitiveEdge: 85 },
    });
    const result = buildIdeaComparison([a, b]);
    const row = result?.rows.find((r) => r.key === "competitiveEdge");
    expect(row?.cells.map((c) => c.unknown)).toEqual([true, true]);
    expect(row?.cells.map((c) => c.best)).toEqual([false, false]);
  });
});

describe("buildIdeaComparison — top idea and advisory", () => {
  it("topId is the strict max of the stored final score and the advisory names it", () => {
    const a = makeIdea({ id: "a", title: "فروشگاه صنایع‌دستی", finalScore: 72.3 });
    const b = makeIdea({ id: "b", title: "پنل اشتراک محتوا", finalScore: 58.2 });
    const result = buildIdeaComparison([a, b]);
    expect(result?.topId).toBe("a");
    expect(result?.tie).toBe(false);
    expect(result?.advisory).toContain("فروشگاه صنایع‌دستی");
    expect(result?.advisory).toContain("مشورتی");
    expect(result?.advisory).toContain("مدرک بازار");
  });

  it("an exact final-score tie selects nobody and says so plainly", () => {
    const a = makeIdea({ id: "a", title: "الف", finalScore: 66 });
    const b = makeIdea({ id: "b", title: "ب", finalScore: 66 });
    const result = buildIdeaComparison([a, b]);
    expect(result?.topId).toBeNull();
    expect(result?.tie).toBe(true);
    expect(result?.advisory).toContain("برابر است");
    expect(result?.advisory).toContain("برنده‌ای انتخاب نمی‌کند");
  });
});

describe("parseUnknownCriteria — defensive JSON read", () => {
  it("parses a valid list, degrades corrupt rows to empty, and never guesses", () => {
    expect(parseUnknownCriteria('["problemIntensity","competitiveEdge"]')).toEqual([
      "problemIntensity",
      "competitiveEdge",
    ]);
    expect(parseUnknownCriteria("not-json")).toEqual([]);
    expect(parseUnknownCriteria('{"x":1}')).toEqual([]);
    expect(parseUnknownCriteria('["ok",42,null]')).toEqual(["ok"]);
    expect(parseUnknownCriteria(null)).toEqual([]);
    expect(parseUnknownCriteria(undefined)).toEqual([]);
    expect(parseUnknownCriteria("")).toEqual([]);
  });
});
