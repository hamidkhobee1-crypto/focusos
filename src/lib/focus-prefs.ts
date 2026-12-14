/**
 * Focus timer preferences (wave #68 — «تمرکز حرفه‌ای‌تر»): pure, node-testable
 * parsing of the account-level focus settings stored on UserSettings
 * (focusDurations as a JSON number[] string, focusDefaultMinutes,
 * focusDailyGoalMinutes). The API returns the RAW string — exactly like the
 * idea research links — and this module is the single safe parser for it.
 *
 * Honest degradation: anything invalid/empty/out-of-range falls back to the
 * original contract durations [15, 25, 45, 60]; nothing is ever fabricated,
 * and a corrupted row can never break the focus page (the backend start
 * schema allows integer 5–240 minutes).
 */

export const FOCUS_DURATION_MIN = 5;
export const FOCUS_DURATION_MAX = 240;
export const FOCUS_DURATIONS_FALLBACK: readonly number[] = [15, 25, 45, 60];
/** At most 10 chips — keeps the timer form compact and professional. */
export const FOCUS_DURATIONS_MAX_COUNT = 10;

function isValidDuration(v: unknown): v is number {
  return typeof v === "number" && Number.isInteger(v) && v >= FOCUS_DURATION_MIN && v <= FOCUS_DURATION_MAX;
}

/**
 * Parse the stored focusDurations JSON string into a clean ascending list.
 * Accepts the raw string, null/undefined (legacy rows), or an already-parsed
 * array. Invalid entries are dropped (never invented), duplicates removed,
 * result sorted ascending; an empty result falls back to the original four.
 */
export function parseFocusDurations(raw: string | number[] | null | undefined): number[] {
  let candidate: unknown = raw;
  if (typeof candidate === "string") {
    try {
      candidate = JSON.parse(candidate);
    } catch {
      return [...FOCUS_DURATIONS_FALLBACK];
    }
  }
  if (!Array.isArray(candidate)) return [...FOCUS_DURATIONS_FALLBACK];
  const unique = Array.from(new Set(candidate.filter(isValidDuration))) as number[];
  if (unique.length === 0) return [...FOCUS_DURATIONS_FALLBACK];
  unique.sort((a, b) => a - b);
  return unique.slice(0, FOCUS_DURATIONS_MAX_COUNT);
}

/**
 * Resolve the initially-selected session length: the stored default when it
 * is one of the offered durations; otherwise 25 when offered; otherwise the
 * smallest offered duration. Always a real member of the duration list.
 */
export function resolveFocusDefaultMinutes(
  durations: readonly number[],
  stored: number | string | null | undefined,
): number {
  const value = typeof stored === "string" ? Number(stored) : stored;
  if (typeof value === "number" && Number.isInteger(value) && value >= FOCUS_DURATION_MIN && value <= FOCUS_DURATION_MAX && durations.includes(value)) {
    return value;
  }
  if (durations.includes(25)) return 25;
  return durations[0];
}

/**
 * Parse the daily focus goal (minutes). 0 or invalid = no goal (honest:
 * the widget then says the goal is not set instead of inventing one).
 */
export function parseFocusDailyGoal(raw: number | string | null | undefined): number {
  const value = typeof raw === "string" ? Number(raw) : raw;
  if (typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 960) return value;
  return 0;
}
