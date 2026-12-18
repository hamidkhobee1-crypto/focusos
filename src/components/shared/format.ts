/**
 * Persian formatting helpers. All numbers are rendered with fa-IR digits.
 */

export function formatFa(n: number): string {
  return new Intl.NumberFormat("fa-IR").format(n);
}

export function formatMinutes(min: number): string {
  const m = Math.max(0, Math.round(min));
  const h = Math.floor(m / 60);
  const r = m % 60;
  if (h === 0) return `${formatFa(r)} دقیقه`;
  if (r === 0) return `${formatFa(h)} ساعت`;
  return `${formatFa(h)} ساعت و ${formatFa(r)} دقیقه`;
}

function safeFormat(iso: string, tz: string, opts: Intl.DateTimeFormatOptions): string {
  try {
    return new Intl.DateTimeFormat("fa-IR", { timeZone: tz, ...opts }).format(new Date(iso));
  } catch {
    return new Intl.DateTimeFormat("fa-IR", opts).format(new Date(iso));
  }
}

export function formatDateFa(iso: string | null | undefined, tz: string): string {
  if (!iso) return "—";
  return safeFormat(iso, tz, { dateStyle: "medium" });
}

export function formatDateTimeFa(iso: string | null | undefined, tz: string): string {
  if (!iso) return "—";
  return safeFormat(iso, tz, { dateStyle: "medium", timeStyle: "short" });
}

/** Renders a YYYY-MM-DD plan date (interpreted as UTC noon to stay tz-stable). */
export function formatDayStringFa(date: string, tz: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return date;
  return safeFormat(`${date}T12:00:00Z`, tz, { dateStyle: "full" });
}

/** ISO string -> local «YYYY-MM-DDTHH:mm» value (browser-local time). */
export function isoToLocalInput(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Local «YYYY-MM-DDTHH:mm» value -> ISO string, or null when empty/invalid. */
export function localInputToIso(value: string): string | null {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

export const PROJECT_STATUS_LABELS: Record<string, string> = {
  IDEA: "ایده",
  RESEARCH: "در تحقیق",
  PLANNED: "برنامه‌ریزی‌شده",
  ACTIVE: "فعال",
  PAUSED: "متوقف",
  BLOCKED: "مسدود",
  BACKLOG: "در صندوق",
  ARCHIVED: "آرشیو",
  COMPLETED: "تکمیل‌شده",
  CANCELLED: "لغوشده",
};

export const TASK_STATUS_LABELS: Record<string, string> = {
  TODO: "انجام‌نشده",
  IN_PROGRESS: "در حال انجام",
  BLOCKED: "مسدود",
  REVIEW: "در بازبینی",
  DONE: "انجام‌شده",
  CANCELLED: "لغوشده",
};

export const PRIORITY_LABELS: Record<string, string> = {
  CRITICAL: "بحرانی",
  HIGH: "بالا",
  MEDIUM: "متوسط",
  LOW: "پایین",
};

export const TASK_STATUS_ORDER = ["TODO", "IN_PROGRESS", "REVIEW", "BLOCKED", "DONE", "CANCELLED"] as const;

export const OPEN_TASK_STATUSES = ["TODO", "IN_PROGRESS", "REVIEW", "BLOCKED"] as const;

export type BadgeVariant = "default" | "secondary" | "destructive" | "outline";

export interface StatusTone {
  variant: BadgeVariant;
  className?: string;
}

const STATUS_TONES: Record<string, StatusTone> = {
  ACTIVE: { variant: "default" },
  DONE: { variant: "secondary" },
  COMPLETED: { variant: "secondary" },
  DELIVERED: { variant: "secondary" },
  IN_PROGRESS: { variant: "secondary" },
  REVIEW: { variant: "secondary" },
  RESEARCH: { variant: "secondary" },
  PAUSED: { variant: "outline", className: "text-muted-foreground" },
  PLANNED: { variant: "outline" },
  TODO: { variant: "outline" },
  OPEN: { variant: "outline" },
  IDEA: { variant: "outline" },
  BACKLOG: { variant: "outline" },
  PENDING: { variant: "outline" },
  ARCHIVED: { variant: "outline", className: "text-muted-foreground" },
  BLOCKED: { variant: "destructive" },
  CANCELLED: { variant: "destructive" },
};

export function statusTone(status: string): StatusTone {
  return STATUS_TONES[status] ?? { variant: "outline" };
}

export function priorityTone(priority: string): StatusTone {
  switch (priority) {
    case "CRITICAL":
      return { variant: "destructive" };
    case "HIGH":
      return { variant: "default", className: "bg-accent text-accent-foreground" };
    case "MEDIUM":
      return { variant: "secondary" };
    case "LOW":
      return { variant: "outline", className: "text-muted-foreground" };
    default:
      return { variant: "outline" };
  }
}

export function isPastDate(iso: string | null | undefined): boolean {
  if (!iso) return false;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return false;
  return d.getTime() < Date.now();
}

export const CURRENCY_LABELS: Record<string, string> = {
  // Wave #85 — «ارز را ریال نگذار تومان باشد»: TOMAN is the product's
  // Iranian currency. IRR stays ONLY as an honest display fallback for any
  // row that predates the 2026-12-18 conversion and was somehow left
  // unconverted — it is never offered as a choice anywhere.
  TOMAN: "تومان",
  IRR: "ریال",
  USD: "دلار",
  EUR: "یورو",
};

export function currencyLabel(code: string): string {
  return CURRENCY_LABELS[code] ?? code;
}
