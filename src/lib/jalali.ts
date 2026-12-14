/**
 * Jalali (Shamsi) calendar — pure, dependency-free conversion.
 *
 * Decision #64: EVERY user-visible date in FocusOS is Jalali. Display
 * helpers already format with the fa-IR locale (ICU default calendar =
 * Persian), but the native <input type="date|datetime-local"> pickers are
 * Gregorian. This module powers the JalaliDateInput component so the user
 * reads AND enters dates in the Shamsi calendar everywhere.
 *
 * Algorithm: the well-known 33-year cycle rule (jalaali-js, MIT) —
 * accurate for the whole modern era. Pure functions only: no locale
 * objects, no timezone surprises (days are treated as civil Y/M/D).
 */

const PERSIAN_DIGITS = ["۰", "۱", "۲", "۳", "۴", "۵", "۶", "۷", "۸", "۹"];

export const JALALI_MONTHS_FA = [
  "فروردین",
  "اردیبهشت",
  "خرداد",
  "تیر",
  "مرداد",
  "شهریور",
  "مهر",
  "آبان",
  "آذر",
  "دی",
  "بهمن",
  "اسفند",
] as const;

export interface JalaliDate {
  jy: number;
  jm: number; // 1..12
  jd: number; // 1..31
}

function div(a: number, b: number): number {
  return Math.trunc(a / b);
}
function mod(a: number, b: number): number {
  return a - Math.trunc(a / b) * b;
}

/** Gregorian Y/M/D → Julian Day Number. */
function g2d(gy: number, gm: number, gd: number): number {
  let d =
    div((gy + div(gm - 8, 6) + 100_100) * 1461, 4) +
    div(153 * mod(gm + 9, 12) + 2, 5) +
    gd -
    348_404_08;
  d = d - div(div(gy + 100_100 + div(gm - 8, 6), 100) * 3, 4) + 752;
  return d;
}

/** Julian Day Number → Gregorian Y/M/D. */
function d2g(jdn: number): { gy: number; gm: number; gd: number } {
  let j = 4 * jdn + 139_361_631;
  j = j + div(div(4 * jdn + 183_187_720, 146_097) * 3, 4) * 4 - 3908;
  const i = div(mod(j, 1461), 4) * 5 + 308;
  const gd = div(mod(i, 153), 5) + 1;
  const gm = mod(div(i, 153), 12) + 1;
  const gy = div(j, 1461) - 100_100 + div(8 - gm, 6);
  return { gy, gm, gd };
}

const BREAKS = [
  -61, 9, 38, 199, 426, 686, 756, 818, 1111, 1181, 1210, 1635, 2060, 2097,
  2192, 2262, 2324, 2394, 2456, 3178,
];

function jalCal(jy: number, withoutLeap: boolean): {
  leap: number;
  gy: number;
  march: number;
} {
  const bl = BREAKS.length;
  const gy = jy + 621;
  let leapJ = -14;
  let jp = BREAKS[0]!;
  let jump = 0;
  let n = 0;
  for (let i = 1; i < bl; i += 1) {
    const jm = BREAKS[i]!;
    jump = jm - jp;
    if (jy < jm) break;
    leapJ = leapJ + div(jump, 33) * 8 + div(mod(jump, 33), 4);
    jp = jm;
  }
  n = jy - jp;
  leapJ = leapJ + div(n, 33) * 8 + div(mod(n, 33) + 3, 4);
  if (mod(jump, 33) === 4 && jump - n === 4) leapJ += 1;
  const leapG = div(gy, 4) - div((div(gy, 100) + 1) * 3, 4) - 150;
  const march = 20 + leapJ - leapG;
  let leap = 0;
  if (!withoutLeap) {
    let nn = n;
    if (jump - nn < 6) nn = nn - jump + div(jump + 4, 33) * 33;
    leap = mod(mod(nn + 1, 33) - 1, 4);
    if (leap === -1) leap = 4;
  }
  return { leap, gy, march };
}

function j2d(jy: number, jm: number, jd: number): number {
  const r = jalCal(jy, true);
  return g2d(r.gy, 3, r.march) + (jm - 1) * 31 - div(jm, 7) * (jm - 7) + jd - 1;
}

function d2j(jdn: number): JalaliDate {
  const gy = d2g(jdn).gy;
  const jy = gy - 621;
  const r = jalCal(jy, false);
  const jdn1f = g2d(gy, 3, r.march);
  let k = jdn - jdn1f;
  if (k >= 0) {
    if (k <= 185) {
      return { jy, jm: 1 + div(k, 31), jd: mod(k, 31) + 1 };
    }
    k -= 186;
    return { jy, jm: 7 + div(k, 30), jd: mod(k, 30) + 1 };
  }
  // Previous Jalali year — exactly the reference algorithm: k is shifted by
  // 179 (+1 when the ANCHOR year flags leap) and mapped onto months 7..12.
  k += 179;
  if (r.leap === 1) k += 1;
  return { jy: jy - 1, jm: 7 + div(k, 30), jd: mod(k, 30) + 1 };
}

export function isJalaliLeapYear(jy: number): boolean {
  return jalCal(jy, false).leap === 0;
}

/** Day length of a Jalali month (1-6 → 31, 7-11 → 30, 12 → 29/30). */
export function jalaliMonthLength(jy: number, jm: number): number {
  if (jm <= 6) return 31;
  if (jm <= 11) return 30;
  return isJalaliLeapYear(jy) ? 30 : 29;
}

/** Gregorian civil Y/M/D → Jalali. */
export function gregorianToJalali(gy: number, gm: number, gd: number): JalaliDate {
  return d2j(g2d(gy, gm, gd));
}

/** Jalali → Gregorian civil Y/M/D. */
export function jalaliToGregorian(jy: number, jm: number, jd: number): {
  gy: number;
  gm: number;
  gd: number;
} {
  return d2g(j2d(jy, jm, jd));
}

/** Persian digits (fa-IR) for a non-negative integer, no grouping. */
export function toFaDigits(n: number): string {
  return faDigitsStr(String(Math.max(0, Math.round(n))));
}

/** Map every ASCII digit in a string to its Persian glyph. */
export function faDigitsStr(s: string): string {
  return s
    .split("")
    .map((ch) => (/\d/.test(ch) ? PERSIAN_DIGITS[Number(ch)]! : ch))
    .join("");
}

/** Jalali date → «۱۴۰۵/۰۹/۲۳». */
export function formatJalaliNumeric(d: JalaliDate): string {
  const two = (v: number) => (v < 10 ? "0" : "") + String(v);
  return `${toFaDigits(d.jy)}/${faDigitsStr(two(d.jm))}/${faDigitsStr(two(d.jd))}`;
}

/**
 * ISO instant (or YYYY-MM-DD day string) → Jalali parts, resolved in the
 * given IANA timezone so the user always sees their own business day.
 * Day strings are interpreted as UTC noon (tz-stable, like formatDayStringFa).
 */
export function isoToJalali(iso: string, tz: string): JalaliDate | null {
  const d = new Date(/^\d{4}-\d{2}-\d{2}$/.test(iso) ? `${iso}T12:00:00Z` : iso);
  if (Number.isNaN(d.getTime())) return null;
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const [y, m, day] = fmt.format(d).split("-").map(Number);
  return gregorianToJalali(y!, m!, day!);
}

/** Browser-local (no explicit tz) ISO instant → Jalali parts, for form inputs. */
export function isoLocalToJalali(iso: string | null | undefined): JalaliDate | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return gregorianToJalali(d.getFullYear(), d.getMonth() + 1, d.getDate());
}

/** Jalali parts + local wall-clock time → ISO instant (browser-local, like localInputToIso). */
export function jalaliLocalToIso(
  jy: number,
  jm: number,
  jd: number,
  hour = 0,
  minute = 0
): string | null {
  if (
    !Number.isInteger(jy) ||
    !Number.isInteger(jm) ||
    !Number.isInteger(jd) ||
    jm < 1 ||
    jm > 12 ||
    jd < 1 ||
    jd > jalaliMonthLength(jy, jm) ||
    hour < 0 ||
    hour > 23 ||
    minute < 0 ||
    minute > 59
  ) {
    return null;
  }
  const g = jalaliToGregorian(jy, jm, jd);
  const d = new Date(g.gy, g.gm - 1, g.gd, hour, minute, 0, 0);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/** Today's Jalali date in a timezone (or browser-local when tz omitted). */
export function todayJalali(tz?: string): JalaliDate {
  const d = new Date();
  if (!tz) return gregorianToJalali(d.getFullYear(), d.getMonth() + 1, d.getDate());
  return isoToJalali(d.toISOString(), tz)!;
}
