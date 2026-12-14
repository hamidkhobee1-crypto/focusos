/**
 * Unit — wave #69 agent prefs: the pure parser is the single honest
 * authority for the agent mode, its bounded JSON prefs, quiet hours, and the
 * daily auto-action counter reset. Invalid input NEVER re-activates the
 * agent (fallback is always OFF / safe defaults).
 */
import { describe, expect, it } from "vitest";
import {
  AGENT_MODES,
  AGENT_PREFS_DEFAULT,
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
