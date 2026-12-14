import { describe, expect, it } from "vitest";
import {
  applyProvenanceDelta,
  composeFieldSources,
  countConfirmedFields,
  FIELD_SOURCE_LABELS,
  FIELD_SOURCE_TAGS,
  parseFieldSources,
  serializeFieldSources,
} from "@/lib/provenance";

describe("provenance ledger — 7-tag vocabulary", () => {
  it("has exactly the 7 spec tags and a Persian label for each", () => {
    expect(FIELD_SOURCE_TAGS).toEqual([
      "EXTRACTED",
      "RESEARCHED",
      "INFERRED",
      "ESTIMATED",
      "USER_CONFIRMED",
      "UNKNOWN",
      "REJECTED",
    ]);
    for (const tag of FIELD_SOURCE_TAGS) {
      expect(FIELD_SOURCE_LABELS[tag]).toBeTruthy();
    }
  });
});

describe("composeFieldSources (create path)", () => {
  it("AI intake: unconfirmed tracked fields are EXTRACTED, confirmed ones USER_CONFIRMED", () => {
    const ledger = composeFieldSources({
      intakeSource: "AI_INTAKE",
      confirmedFields: ["problem", "revenueModel"],
    });
    expect(ledger.problem).toEqual({ tag: "USER_CONFIRMED", version: 1 });
    expect(ledger.description.tag).toBe("EXTRACTED");
    expect(ledger.tags.tag).toBe("EXTRACTED");
    expect(Object.keys(ledger).sort()).toEqual(
      [
        "capitalNotes",
        "category",
        "competitors",
        "description",
        "difficultyNotes",
        "features",
        "problem",
        "revenueModel",
        "revenuePaths",
        "riskNotes",
        "tags",
        "targetCustomer",
        // Wave 67 — the five comprehensive families ride the tracked set.
        "strengths",
        "weaknesses",
        "productionSteps",
        "advertisingChannels",
        "acquisitionChannels",
      ].sort()
    );
  });

  it("manual intake: authored fields are USER_CONFIRMED by definition", () => {
    const ledger = composeFieldSources({
      intakeSource: "MANUAL",
      confirmedFields: ["description", "problem"],
    });
    expect(ledger.description).toEqual({ tag: "USER_CONFIRMED", version: 1 });
    expect(Object.keys(ledger)).toEqual(["description", "problem"]);
  });

  it("explicit fieldFlags override base and confirmed (RESEARCHED with source)", () => {
    const ledger = composeFieldSources({
      intakeSource: "AI_INTAKE",
      confirmedFields: ["problem"],
      fieldFlags: {
        revenueModel: { tag: "RESEARCHED", sourceUrl: "https://example.com/market" },
        problem: { tag: "REJECTED" },
      },
    });
    expect(ledger.revenueModel).toEqual({
      tag: "RESEARCHED",
      sourceUrl: "https://example.com/market",
      version: 1,
    });
    // A REJECTED flag beats the confirm toggle — explicit user action wins.
    expect(ledger.problem.tag).toBe("REJECTED");
  });

  it("unknown field names in flags and confirmations are ignored", () => {
    const ledger = composeFieldSources({
      intakeSource: "AI_INTAKE",
      confirmedFields: ["hackerField", "title"],
      fieldFlags: { evil: { tag: "USER_CONFIRMED" } },
    });
    // The normal base ledger exists, but no entry is created for unknown names.
    expect(ledger["hackerField"]).toBeUndefined();
    expect(ledger["evil"]).toBeUndefined();
    expect(ledger["title"]).toBeUndefined();
    // 12 tracked fields (wave #57) + 5 comprehensive families (wave #67) = 17.
    expect(Object.keys(ledger)).toHaveLength(17);
  });
});

describe("parseFieldSources (read path, backward compatible)", () => {
  it("parses the v2 object shape and clamps entries", () => {
    const raw = JSON.stringify({
      problem: { tag: "USER_CONFIRMED", version: 3 },
      revenueModel: { tag: "RESEARCHED", sourceUrl: "https://x.ir/a", confidence: 80, version: 2 },
    });
    const ledger = parseFieldSources(raw);
    expect(ledger.problem).toEqual({ tag: "USER_CONFIRMED", version: 3 });
    expect(ledger.revenueModel).toEqual({
      tag: "RESEARCHED",
      sourceUrl: "https://x.ir/a",
      confidence: 80,
      version: 2,
    });
  });

  it("maps legacy v1 string rows (USER_EDITED → USER_CONFIRMED, version 1)", () => {
    const raw = JSON.stringify({ problem: "USER_EDITED", tags: "EXTRACTED" });
    const ledger = parseFieldSources(raw);
    expect(ledger.problem).toEqual({ tag: "USER_CONFIRMED", version: 1 });
    expect(ledger.tags).toEqual({ tag: "EXTRACTED", version: 1 });
  });

  it("drops corrupt rows and invalid tags instead of guessing", () => {
    const raw = JSON.stringify({ problem: "SUSPICIOUS", evil: { tag: "HACK", version: 1 }, junk: 42 });
    expect(parseFieldSources(raw)).toEqual({});
    expect(parseFieldSources("not json")).toEqual({});
    expect(parseFieldSources(null)).toEqual({});
    expect(parseFieldSources("[1,2]")).toEqual({});
  });

  it("counts only USER_CONFIRMED as confirmed for the evidence score", () => {
    const ledger = parseFieldSources(
      JSON.stringify({
        a: "USER_CONFIRMED",
        b: "USER_EDITED",
        c: { tag: "RESEARCHED", version: 1 },
        d: { tag: "UNKNOWN", version: 1 },
      })
    );
    expect(countConfirmedFields(ledger)).toBe(2);
  });
});

describe("serializeFieldSources", () => {
  it("round-trips and produces stable sorted JSON", () => {
    const ledger = composeFieldSources({
      intakeSource: "AI_INTAKE",
      confirmedFields: ["problem"],
    });
    const raw = serializeFieldSources(ledger);
    expect(parseFieldSources(raw)).toEqual(ledger);
    const again = serializeFieldSources(composeFieldSources({ intakeSource: "AI_INTAKE", confirmedFields: ["problem"] }));
    expect(raw).toBe(again);
    expect(raw.indexOf('"category"')).toBeLessThan(raw.indexOf('"targetCustomer"'));
  });
});

describe("applyProvenanceDelta (update path)", () => {
  const base = composeFieldSources({
    intakeSource: "AI_INTAKE",
    confirmedFields: ["problem"],
  });

  it("marks fields confirmed without touching the rest", () => {
    const next = applyProvenanceDelta(base, { confirmedFields: ["description"] });
    expect(next.problem).toEqual(base.problem); // untouched, same version
    // description was EXTRACTED v1 → confirming changes the tag → version 2.
    expect(next.description).toEqual({ tag: "USER_CONFIRMED", version: 2 });
    expect(next.revenueModel.tag).toBe("EXTRACTED");
  });

  it("re-confirming an already-confirmed field does not bump the version", () => {
    const next = applyProvenanceDelta(base, { confirmedFields: ["problem"] });
    expect(next.problem).toEqual({ tag: "USER_CONFIRMED", version: 1 });
  });

  it("bumps the change version on a real change and keeps it on a no-op", () => {
    const once = applyProvenanceDelta(base, {
      fieldFlags: { revenueModel: { tag: "RESEARCHED", sourceUrl: "https://a.ir" } },
    });
    expect(once.revenueModel.version).toBe(2);
    const twice = applyProvenanceDelta(once, {
      fieldFlags: { revenueModel: { tag: "RESEARCHED", sourceUrl: "https://a.ir" } },
    });
    expect(twice.revenueModel.version).toBe(2); // same tag+meta → no bump
    const thrice = applyProvenanceDelta(twice, {
      fieldFlags: { revenueModel: { tag: "UNKNOWN" } },
    });
    expect(thrice.revenueModel).toEqual({ tag: "UNKNOWN", version: 3 });
  });

  it("earlier confirmations survive a partial delta", () => {
    const next = applyProvenanceDelta(base, {
      fieldFlags: { tags: { tag: "UNKNOWN" } },
    });
    expect(next.problem).toEqual({ tag: "USER_CONFIRMED", version: 1 });
    // tags was EXTRACTED v1 → UNKNOWN changes the tag → version 2.
    expect(next.tags).toEqual({ tag: "UNKNOWN", version: 2 });
  });

  it("ignores unknown fields and empty deltas", () => {
    const next = applyProvenanceDelta(base, {
      confirmedFields: ["nope"],
      fieldFlags: { nope: { tag: "USER_CONFIRMED" } },
    });
    expect(next).toEqual(base);
  });
});
