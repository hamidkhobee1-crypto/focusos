import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  formatDayStringFa,
  formatDateFa,
} from "@/components/shared/format";
import {
  formatJalaliNumeric,
  gregorianToJalali,
  isoLocalToJalali,
  isoToJalali,
  isJalaliLeapYear,
  jalaliLocalToIso,
  jalaliMonthLength,
  jalaliToGregorian,
  JALALI_MONTHS_FA,
  todayJalali,
  toFaDigits,
} from "@/lib/jalali";

/** Decision #64 — Jalali calendar is a pure, anchored, round-trip contract. */
describe("jalali conversion — historical anchors", () => {
  it("Nowruz anchors: 1403/1404/1405 start on the real Gregorian days", () => {
    expect(gregorianToJalali(2024, 3, 20)).toEqual({ jy: 1403, jm: 1, jd: 1 });
    expect(gregorianToJalali(2025, 3, 21)).toEqual({ jy: 1404, jm: 1, jd: 1 });
    expect(gregorianToJalali(2026, 3, 21)).toEqual({ jy: 1405, jm: 1, jd: 1 });
  });

  it("the day before each Nowruz maps to the previous year's Esfand end", () => {
    // 1403 is a leap Jalali year → Esfand has 30 days.
    expect(gregorianToJalali(2025, 3, 20)).toEqual({ jy: 1403, jm: 12, jd: 30 });
    // 1404 is not leap → Esfand has 29 days.
    expect(gregorianToJalali(2026, 3, 20)).toEqual({ jy: 1404, jm: 12, jd: 29 });
  });

  it("2026-12-14 (the wave #64 build day) is 1405/09/23 in آذر", () => {
    const j = gregorianToJalali(2026, 12, 14);
    expect(j).toEqual({ jy: 1405, jm: 9, jd: 23 });
    expect(JALALI_MONTHS_FA[8]).toBe("آذر");
  });

  it("month lengths follow the 31/30/29-30 rule", () => {
    expect(jalaliMonthLength(1405, 1)).toBe(31);
    expect(jalaliMonthLength(1405, 6)).toBe(31);
    expect(jalaliMonthLength(1405, 7)).toBe(30);
    expect(jalaliMonthLength(1405, 11)).toBe(30);
    expect(jalaliMonthLength(1405, 12)).toBe(29);
    expect(jalaliMonthLength(1403, 12)).toBe(30);
    expect(isJalaliLeapYear(1403)).toBe(true);
    expect(isJalaliLeapYear(1404)).toBe(false);
    expect(isJalaliLeapYear(1407)).toBe(false);
    expect(isJalaliLeapYear(1408)).toBe(true);
  });

  it("jalaliToGregorian is the exact inverse over a dense modern range", () => {
    // Sample every 3rd day across four Gregorian years (leap boundaries incl.).
    const start = Date.UTC(2023, 0, 1);
    const end = Date.UTC(2028, 11, 31);
    for (let t = start; t <= end; t += 3 * 86_400_000) {
      const d = new Date(t);
      const gy = d.getUTCFullYear();
      const gm = d.getUTCMonth() + 1;
      const gd = d.getUTCDate();
      const j = gregorianToJalali(gy, gm, gd);
      expect(j.jd).toBeGreaterThanOrEqual(1);
      expect(j.jd).toBeLessThanOrEqual(jalaliMonthLength(j.jy, j.jm));
      const back = jalaliToGregorian(j.jy, j.jm, j.jd);
      expect({ gy: back.gy, gm: back.gm, gd: back.gd }).toEqual({ gy, gm, gd });
    }
  });

  it("jalaliToGregorian → gregorianToJalali round-trips for every month-day combo of 1405", () => {
    for (let jm = 1; jm <= 12; jm += 1) {
      const len = jalaliMonthLength(1405, jm);
      for (let jd = 1; jd <= len; jd += 1) {
        const g = jalaliToGregorian(1405, jm, jd);
        expect(gregorianToJalali(g.gy, g.gm, g.gd)).toEqual({ jy: 1405, jm, jd });
      }
    }
  });
});

describe("jalali formatting and input helpers", () => {
  it("formatJalaliNumeric renders Persian digits", () => {
    expect(formatJalaliNumeric({ jy: 1405, jm: 9, jd: 23 })).toBe("۱۴۰۵/۰۹/۲۳");
    expect(formatJalaliNumeric({ jy: 1404, jm: 1, jd: 1 })).toBe("۱۴۰۴/۰۱/۰۱");
    expect(toFaDigits(25)).toBe("۲۵");
  });

  it("isoToJalali resolves the business day in the user timezone", () => {
    // 2026-12-13T22:00Z is already 2026-12-14 in Tehran → same Jalali day.
    const tehran = isoToJalali("2026-12-13T22:00:00Z", "Asia/Tehran");
    expect(tehran).toEqual({ jy: 1405, jm: 9, jd: 23 });
    // UTC-only view would still be 12-13 → 1405/09/22.
    const utc = isoToJalali("2026-12-13T22:00:00Z", "UTC");
    expect(utc).toEqual({ jy: 1405, jm: 9, jd: 22 });
    // Day strings are stable (UTC-noon rule).
    expect(isoToJalali("2026-12-14", "Asia/Tehran")).toEqual({ jy: 1405, jm: 9, jd: 23 });
    expect(isoToJalali("not-a-date", "Asia/Tehran")).toBeNull();
  });

  it("isoLocalToJalali / jalaliLocalToIso keep the browser-local wire contract", () => {
    // 2026-12-14T10:30 local (sandbox tz) → Jalali 1405/09/23.
    const iso = new Date(2026, 11, 14, 10, 30).toISOString();
    const j = isoLocalToJalali(iso);
    expect(j).toEqual({ jy: 1405, jm: 9, jd: 23 });
    const back = jalaliLocalToIso(1405, 9, 23, 10, 30);
    expect(back).toBe(iso);
    expect(isoLocalToJalali(null)).toBeNull();
    expect(isoLocalToJalali("garbage")).toBeNull();
  });

  it("jalaliLocalToIso rejects impossible dates honestly (no silent wrap)", () => {
    expect(jalaliLocalToIso(1405, 12, 30, 0, 0)).toBeNull(); // 1405 not leap
    expect(jalaliLocalToIso(1403, 12, 30, 0, 0)).not.toBeNull(); // 1403 leap
    expect(jalaliLocalToIso(1405, 13, 1, 0, 0)).toBeNull();
    expect(jalaliLocalToIso(1405, 1, 0, 0, 0)).toBeNull();
    expect(jalaliLocalToIso(1405, 1, 1, 24, 0)).toBeNull();
    expect(jalaliLocalToIso(1405, 1, 1, 0, 60)).toBeNull();
  });

  it("todayJalali agrees with isoToJalali(now)", () => {
    const tz = "Asia/Tehran";
    expect(todayJalali(tz)).toEqual(isoToJalali(new Date().toISOString(), tz));
    expect(todayJalali()).not.toBeNull();
  });
});

describe("Jalali DISPLAY contract (decision #64) — format.ts helpers", () => {
  it("render the Persian calendar, never a Gregorian year", () => {
    const full = formatDayStringFa("2026-12-14", "Asia/Tehran");
    expect(full).toContain("آذر");
    expect(full).toContain("۱۴۰۵");
    expect(full).not.toContain("2026");
    const medium = formatDateFa("2026-12-14T08:00:00Z", "Asia/Tehran");
    expect(medium).toContain("۱۴۰۵");
    expect(medium).not.toContain("2026");
    expect(formatDateFa(null, "Asia/Tehran")).toBe("—");
  });
});

describe("Jalali SOURCE contract (decision #64) — no native Gregorian pickers", () => {
  it("no date/datetime-local native inputs anywhere in src", () => {
    // The JalaliDateInput component replaced every one of them; the native
    // pickers render Gregorian calendars and must never come back.
    const SRC = path.join(__dirname, "../../src");
    const offenders: string[] = [];
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (/\.(ts|tsx)$/.test(entry.name)) {
          if (/type="date"|type="datetime-local"/.test(readFileSync(full, "utf8"))) {
            offenders.push(path.relative(SRC, full));
          }
        }
      }
    };
    walk(SRC);
    expect(offenders, `native Gregorian pickers found in: ${offenders.join(", ")}`).toEqual([]);
  });
});
