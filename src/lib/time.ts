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
  // Find UTC instant whose local representation equals target 00:00
  let guess = new Date(`${target}T00:00:00Z`);
  for (let i = 0; i < 3; i++) {
    const formatted = dayStringInTz(guess, tz);
    const offsetMs = Date.parse(`${formatted}T00:00:00Z`) - guess.getTime();
    if (offsetMs === 0) break;
    guess = new Date(guess.getTime() + offsetMs);
  }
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
