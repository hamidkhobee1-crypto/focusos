/**
 * Unit — wave #69 agent prefs: the pure parser is the single honest
 * authority for the agent mode, its bounded JSON prefs, quiet hours, and the
 * daily auto-action counter reset. Invalid input NEVER re-activates the
 * agent (fallback is always OFF / safe defaults).
 */
import { describe, expect, it } from "vitest";
import {
  AGENT_LEGACY_MODE_ALIASES,
  AGENT_MODES,
  AGENT_PREFS_DEFAULT,
  canAssess,
  canAutoAction,
  canQuickAction,
  canRecommend,
  canSupervise,
  hourInTz,
  isQuietHour,
  parseAgentMode,
  parseAgentPrefs,
  resolveActionsCount,
} from "@/lib/agent-prefs";

describe("parseAgentMode", () => {
  it("keeps every valid mode", () => {
    for (const m of AGENT_MODES) {
      expect(parseAgentMode(m)).toBe(m);
    }
  });

  it("falls back to OFF for null / empty / unknown / lowercase", () => {
    expect(parseAgentMode(null)).toBe("OFF");
    expect(parseAgentMode(undefined)).toBe("OFF");
    expect(parseAgentMode("")).toBe("OFF");
    expect(parseAgentMode("PILOT_SPACE")).toBe("OFF");
    expect(parseAgentMode("pilot")).toBe("OFF"); // strict uppercase — no silent activation
    expect(parseAgentMode("AUTO")).toBe("OFF");
  });
});

describe("parseAgentPrefs", () => {
  it("returns safe defaults for legacy rows", () => {
    expect(parseAgentPrefs("{}")).toEqual(AGENT_PREFS_DEFAULT);
    expect(parseAgentPrefs(null)).toEqual(AGENT_PREFS_DEFAULT);
    expect(parseAgentPrefs(undefined)).toEqual(AGENT_PREFS_DEFAULT);
    expect(parseAgentPrefs("")).toEqual(AGENT_PREFS_DEFAULT);
    expect(parseAgentPrefs("not-json{")).toEqual(AGENT_PREFS_DEFAULT);
    expect(parseAgentPrefs("[1,2]")).toEqual(AGENT_PREFS_DEFAULT); // array is not a prefs object
  });

  it("keeps valid values verbatim", () => {
    expect(parseAgentPrefs(JSON.stringify({ maxActionsPerDay: 3, quietStartHour: 22, quietEndHour: 5 }))).toEqual({
      maxActionsPerDay: 3,
      quietStartHour: 22,
      quietEndHour: 5,
    });
  });

  it("degrades field-by-field — a broken field never disables the whole budget", () => {
    expect(parseAgentPrefs(JSON.stringify({ maxActionsPerDay: 99, quietStartHour: -1, quietEndHour: 8 }))).toEqual({
      maxActionsPerDay: AGENT_PREFS_DEFAULT.maxActionsPerDay, // 99 > limit 50 → default
      quietStartHour: AGENT_PREFS_DEFAULT.quietStartHour, // -1 invalid → default
      quietEndHour: 8, // valid → kept
    });
    expect(parseAgentPrefs(JSON.stringify({ maxActionsPerDay: 1.5 }))).toEqual(AGENT_PREFS_DEFAULT);
  });
});

describe("isQuietHour", () => {
  const base = { maxActionsPerDay: 6, quietStartHour: 23, quietEndHour: 6 };

  it("suppresses the wrap-around window 23→6", () => {
    expect(isQuietHour(base, 23)).toBe(true);
    expect(isQuietHour(base, 2)).toBe(true);
    expect(isQuietHour(base, 5)).toBe(true);
    expect(isQuietHour(base, 6)).toBe(false);
    expect(isQuietHour(base, 12)).toBe(false);
    expect(isQuietHour(base, 22)).toBe(false);
  });

  it("supports a normal (non-wrapping) window", () => {
    const p = { ...base, quietStartHour: 9, quietEndHour: 12 };
    expect(isQuietHour(p, 9)).toBe(true);
    expect(isQuietHour(p, 11)).toBe(true);
    expect(isQuietHour(p, 12)).toBe(false);
    expect(isQuietHour(p, 8)).toBe(false);
  });

  it("is disabled entirely when start equals end (explicit user choice)", () => {
    const p = { ...base, quietStartHour: 8, quietEndHour: 8 };
    expect(isQuietHour(p, 8)).toBe(false);
    expect(isQuietHour(p, 3)).toBe(false);
  });
});

describe("hourInTz", () => {
  it("returns the local hour in Asia/Tehran (UTC+3:30)", () => {
    // 2026-12-15T18:00:00Z → 21:30 Tehran → hour 21
    expect(hourInTz(new Date("2026-12-15T18:00:00Z"), "Asia/Tehran")).toBe(21);
  });

  it("falls back to UTC hour for an invalid tz (never throws)", () => {
    expect(hourInTz(new Date("2026-12-15T18:00:00Z"), "Not/AZone")).toBe(18);
  });
});

describe("resolveActionsCount", () => {
  it("resets the counter on a new day", () => {
    expect(resolveActionsCount("2026-12-14", 4, "2026-12-15")).toBe(0);
    expect(resolveActionsCount("", 4, "2026-12-15")).toBe(0);
  });

  it("keeps the same-day counter", () => {
    expect(resolveActionsCount("2026-12-15", 4, "2026-12-15")).toBe(4);
  });

  it("never trusts a corrupted counter", () => {
    expect(resolveActionsCount("2026-12-15", -3, "2026-12-15")).toBe(0);
    expect(resolveActionsCount("2026-12-15", 2.5, "2026-12-15")).toBe(0);
  });
});

// ── Wave 0.26.2 — the five-tier permission ladder ─────────────────────────
// The ladder is OFF < OBSERVER < ADVISOR < COPILOT < OPERATOR < SUPERVISOR.
// The legacy stored value "PILOT" reads canonically as OPERATOR through the
// alias map — an old row is never invalid, it is canonically interpreted.

describe("five-tier ladder (wave 0.26.2)", () => {
  it("keeps the canonical six values in order", () => {
    expect(AGENT_MODES).toEqual(["OFF", "OBSERVER", "ADVISOR", "COPILOT", "OPERATOR", "SUPERVISOR"]);
  });

  it("maps the legacy PILOT value to OPERATOR — and only the exact uppercase value", () => {
    expect(parseAgentMode("PILOT")).toBe("OPERATOR");
    expect(parseAgentMode("pilot")).toBe("OFF"); // strict — no silent activation
    expect(parseAgentMode(" PILOT")).toBe("OFF"); // no trim-guessing
    expect(parseAgentMode("SUPERVISOR")).toBe("SUPERVISOR");
  });

  it("assesses on every tier above OFF", () => {
    expect(canAssess("OFF")).toBe(false);
    expect(canAssess("OBSERVER")).toBe(true);
    expect(canAssess("ADVISOR")).toBe(true);
    expect(canAssess("COPILOT")).toBe(true);
    expect(canAssess("OPERATOR")).toBe(true);
    expect(canAssess("SUPERVISOR")).toBe(true);
  });

  it("recommends only above the silent OBSERVER rung", () => {
    expect(canRecommend("OFF")).toBe(false);
    expect(canRecommend("OBSERVER")).toBe(false);
    expect(canRecommend("ADVISOR")).toBe(true);
    expect(canRecommend("COPILOT")).toBe(true);
    expect(canRecommend("OPERATOR")).toBe(true);
    expect(canRecommend("SUPERVISOR")).toBe(true);
  });

  it("quick actions need COPILOT or above", () => {
    expect(canQuickAction("OFF")).toBe(false);
    expect(canQuickAction("OBSERVER")).toBe(false);
    expect(canQuickAction("ADVISOR")).toBe(false);
    expect(canQuickAction("COPILOT")).toBe(true);
    expect(canQuickAction("OPERATOR")).toBe(true);
    expect(canQuickAction("SUPERVISOR")).toBe(true);
  });

  it("auto actions need OPERATOR or above", () => {
    expect(canAutoAction("OFF")).toBe(false);
    expect(canAutoAction("OBSERVER")).toBe(false);
    expect(canAutoAction("ADVISOR")).toBe(false);
    expect(canAutoAction("COPILOT")).toBe(false);
    expect(canAutoAction("OPERATOR")).toBe(true);
    expect(canAutoAction("SUPERVISOR")).toBe(true);
  });

  it("only SUPERVISOR supervises", () => {
    for (const m of ["OFF", "OBSERVER", "ADVISOR", "COPILOT", "OPERATOR"] as const) {
      expect(canSupervise(m)).toBe(false);
    }
    expect(canSupervise("SUPERVISOR")).toBe(true);
  });

  it("the legacy alias map carries only documented legacy values", () => {
    expect(Object.keys(AGENT_LEGACY_MODE_ALIASES)).toEqual(["PILOT"]);
    expect(AGENT_LEGACY_MODE_ALIASES.PILOT).toBe("OPERATOR");
  });
});
