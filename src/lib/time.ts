/**
 * Timezone-aware helpers. Dates are stored as UTC instants; the "business day"
 * is resolved with the user's IANA timezone from UserSettings.
 */

export function dayStringInTz(date: Date, tz: string): string {
  // 'en-CA' yields ISO-like YYYY-MM-DD
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(date);
}

export function startOfDayInTz(tz: string, day?: string): Date {
  const target = day ?? dayStringInTz(new Date(), tz);
  // Find the UTC instant whose LOCAL wall clock (in tz) equals target 00:00.
  //
  // The local DAY STRING alone is not enough: for positive offsets (e.g. Asia/
  // Tehran +03:30) the naive guess `target T00:00Z` already falls on target's
  // local DAY — at 03:30 local, not at local midnight — and the old string-only
  // check returned it unchanged. Every day/week window was therefore shifted
  // by the offset for positive-offset timezones (all Iranian users): weekly
  // counters silently read zero whenever the Tehran date ran ahead of the UTC
  // date (after 20:30Z each day, and at every Iranian-week rollover). Exposed
  // by the 0.43.0 gate's red run and fixed here with a local-parts loop that
  // converges on TRUE local midnight (verified for +03:30, +05:30, -05:00, Z).
  let guess = new Date(`${target}T00:00:00Z`);
  for (let i = 0; i < 4; i++) {
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone: tz,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).formatToParts(guess);
    const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? "0");
    const localDay =
      `${get("year")}`.padStart(4, "0") +
      `-${String(get("month")).padStart(2, "0")}` +
      `-${String(get("day")).padStart(2, "0")}`;
    const minutes = get("hour") * 60 + get("minute");
    if (localDay === target) {
      if (minutes === 0) return guess;
      guess = new Date(guess.getTime() - minutes * 60_000); // pull back to local midnight
      continue;
    }
    if (localDay < target) {
      // guess sits on the previous local day (negative offsets): jump forward
      guess = new Date(guess.getTime() + (1440 - minutes) * 60_000);
      continue;
    }
    // guess overshot past target (extreme offsets): pull back past the boundary
    guess = new Date(guess.getTime() - (minutes + 1440) * 60_000);
  }
  // Unreachable for real IANA offsets (±14h) and DST folds (≤2h) — callers
  // build windows around this instant, so the last guess is returned rather
  // than throwing.
  return guess;
}

export function addDays(day: string, days: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function weekStartString(day: string): string {
  // Week starts on Saturday (Iranian convention: شنبه)
  const d = new Date(`${day}T00:00:00Z`);
  const dow = d.getUTCDay(); // 0=Sun..6=Sat
  const diff = (dow + 1) % 7; // days since Saturday
  d.setUTCDate(d.getUTCDate() - diff);
  return d.toISOString().slice(0, 10);
}

export function isValidDayString(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`));
}
