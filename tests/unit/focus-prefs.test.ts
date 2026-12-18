import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
  FOCUS_DURATION_MAX,
  FOCUS_DURATION_MIN,
  FOCUS_DURATIONS_FALLBACK,
  parseFocusDailyGoal,
  parseFocusDurations,
  resolveFocusDefaultMinutes,
} from "@/lib/focus-prefs";
import { settingsUpdateSchema } from "@/lib/validation/schemas";

/**
 * Contract for the focus timer preferences (wave #68 — «تمرکز حرفه‌ای‌تر»):
 * the durations list, the initially-selected length and the daily goal live
 * on UserSettings; the API returns focusDurations as the RAW JSON string and
 * this pure module is the single safe parser for it.
 *
 * Honesty contract: nothing is ever invented — invalid/empty/out-of-range
 * input degrades to the original [15,25,45,60] / 25 / no-goal contract, and
 * the start schema's integer envelope (5–240) is mirrored here so a settings
 * row can never offer a chip the backend would reject.
 */

describe("focus prefs — parseFocusDurations", () => {
  it("parses a valid JSON array, sorted and deduplicated", () => {
    expect(parseFocusDurations('[60,15,25,45,25]')).toEqual([15, 25, 45, 60]);
    expect(parseFocusDurations('[30]')).toEqual([30]);
    expect(parseFocusDurations([90, 5, 240, 90])).toEqual([5, 90, 240]);
  });

  it("accepts an already-parsed array (defensive, API may return either)", () => {
    expect(parseFocusDurations([25, 50])).toEqual([25, 50]);
  });

  it("falls back to the original contract on corrupted JSON", () => {
    expect(parseFocusDurations("not json at all")).toEqual([15, 25, 45, 60]);
    expect(parseFocusDurations("")).toEqual([15, 25, 45, 60]);
    expect(parseFocusDurations(null)).toEqual([15, 25, 45, 60]);
    expect(parseFocusDurations(undefined)).toEqual([15, 25, 45, 60]);
    expect(parseFocusDurations('"a string"')).toEqual([15, 25, 45, 60]);
    expect(parseFocusDurations('{"a":1}')).toEqual([15, 25, 45, 60]);
  });

  it("drops out-of-envelope and non-integer entries (never fabricated)", () => {
    expect(parseFocusDurations("[3,10,241,25.5,30,null]")).toEqual([10, 30]);
    expect(parseFocusDurations("[300]")).toEqual(FOCUS_DURATIONS_FALLBACK);
    expect(parseFocusDurations("[]")).toEqual(FOCUS_DURATIONS_FALLBACK);
  });

  it("caps the list at 10 chips", () => {
    const long = parseFocusDurations("[5,10,15,20,25,30,35,40,45,50,55,60]");
    expect(long.length).toBe(10);
    expect(long).toEqual([5, 10, 15, 20, 25, 30, 35, 40, 45, 50]);
  });

  it("envelope constants mirror the backend start schema", () => {
    expect(FOCUS_DURATION_MIN).toBe(5);
    expect(FOCUS_DURATION_MAX).toBe(240);
  });
});

describe("focus prefs — resolveFocusDefaultMinutes", () => {
  const durations = [10, 25, 50];

  it("uses the stored default when it is one of the offered durations", () => {
    expect(resolveFocusDefaultMinutes(durations, 50)).toBe(50);
    expect(resolveFocusDefaultMinutes(durations, "25")).toBe(25);
  });

  it("falls back to 25 when offered, else the smallest duration", () => {
    expect(resolveFocusDefaultMinutes(durations, 999)).toBe(25);
    expect(resolveFocusDefaultMinutes(durations, null)).toBe(25);
    expect(resolveFocusDefaultMinutes([40, 60], 25)).toBe(40);
    expect(resolveFocusDefaultMinutes([40, 60], undefined)).toBe(40);
  });

  it("rejects out-of-envelope stored defaults", () => {
    expect(resolveFocusDefaultMinutes([10, 25, 50], 3)).toBe(25);
    expect(resolveFocusDefaultMinutes([10, 25, 50], 300)).toBe(25);
    expect(resolveFocusDefaultMinutes([10, 25, 50], 25.5)).toBe(25);
  });
});

describe("focus prefs — parseFocusDailyGoal", () => {
  it("passes through valid integer goals", () => {
    expect(parseFocusDailyGoal(120)).toBe(120);
    expect(parseFocusDailyGoal("45")).toBe(45);
    expect(parseFocusDailyGoal(0)).toBe(0);
  });

  it("honest zero on absent/corrupted/negative values (no invented goal)", () => {
    expect(parseFocusDailyGoal(null)).toBe(0);
    expect(parseFocusDailyGoal(undefined)).toBe(0);
    expect(parseFocusDailyGoal("abc")).toBe(0);
    expect(parseFocusDailyGoal(-10)).toBe(0);
    expect(parseFocusDailyGoal(2000)).toBe(0);
    expect(parseFocusDailyGoal(12.5)).toBe(0);
  });
});

describe("focus prefs — settingsUpdateSchema accepts the new families", () => {
  it("accepts the full focus prefs PATCH", () => {
    const res = settingsUpdateSchema.safeParse({
      focusDurations: [15, 25, 45, 60],
      focusDefaultMinutes: 25,
      focusDailyGoalMinutes: 120,
    });
    expect(res.success).toBe(true);
  });

  it("accepts a partial PATCH (durations alone)", () => {
    expect(settingsUpdateSchema.safeParse({ focusDurations: [30] }).success).toBe(true);
  });

  it("rejects out-of-envelope or malformed focus values", () => {
    expect(settingsUpdateSchema.safeParse({ focusDefaultMinutes: 3 }).success).toBe(false);
    expect(settingsUpdateSchema.safeParse({ focusDefaultMinutes: 300 }).success).toBe(false);
    expect(settingsUpdateSchema.safeParse({ focusDurations: [] }).success).toBe(false);
    expect(settingsUpdateSchema.safeParse({ focusDurations: [5] }).success).toBe(true);
    expect(
      settingsUpdateSchema.safeParse({ focusDurations: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] }).success,
    ).toBe(false);
    expect(settingsUpdateSchema.safeParse({ focusDurations: [12.5] }).success).toBe(false);
    expect(settingsUpdateSchema.safeParse({ focusDailyGoalMinutes: -1 }).success).toBe(false);
    expect(settingsUpdateSchema.safeParse({ focusDailyGoalMinutes: 1000 }).success).toBe(false);
  });
});

/**
 * Wiring by source scan (same instrument as voice-coverage): the focus page
 * must consume the parsed prefs and offer the chips; the settings page must
 * expose the editor; the settings API must persist the three fields.
 */
describe("focus prefs — wiring", () => {
  const repo = join(__dirname, "..", "..");
  const read = (p: string) => readFileSync(join(repo, p), "utf8");

  it("the focus section reads the settings-driven durations/default/goal", () => {
    // Wave #90 — /focus merged into /tasks as the «تمرکز» tab.
    const page = read("src/app/(dashboard)/tasks/sections/focus-section.tsx");
    expect(page).toContain("parseFocusDurations");
    expect(page).toContain("resolveFocusDefaultMinutes");
    expect(page).toContain("parseFocusDailyGoal");
    expect(page).toContain("useSettings");
    // The glance widget next to the clock (wave #68 owner request)
    expect(page).toContain("جلسه در یک نگاه");
  });

  it("the settings page exposes the focus editor and caption choice", () => {
    const page = read("src/app/(dashboard)/settings/sections/settings-main.tsx");
    expect(page).toContain("تنظیمات تمرکز");
    expect(page).toContain("saveFocusPrefs");
    expect(page).toContain("نمایش متن راهنمای صوتی");
    expect(page).toContain("applyVoiceCaptionPref");
  });

  it("the settings API persists the three focus columns", () => {
    const route = read("src/app/api/settings/route.ts");
    expect(route).toContain("focusDefaultMinutes");
    expect(route).toContain("focusDurations");
    expect(route).toContain("focusDailyGoalMinutes");
  });

  it("the prisma migration adds the three columns with the original defaults", () => {
    const sql = read("prisma/migrations/20261215180000_focus_prefs/migration.sql");
    expect(sql).toContain('"focusDefaultMinutes" INTEGER NOT NULL DEFAULT 25');
    expect(sql).toContain('"focusDurations" TEXT NOT NULL DEFAULT \'[15,25,45,60]\'');
    expect(sql).toContain('"focusDailyGoalMinutes" INTEGER NOT NULL DEFAULT 0');
  });
});
