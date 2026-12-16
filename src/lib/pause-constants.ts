/**
 * Wave #80 — pause-ledger constants, shared by the SERVER module (which
 * re-exports them) and the CLIENT components. This file must stay free of
 * any server-only import (db) — it rides the client bundle.
 */

export const PAUSE_CATEGORIES = [
  "PERSONAL",
  "TECHNICAL",
  "RESOURCE_MISSING",
  "NEW_PRIORITY",
  "ENERGY",
  "OTHER",
] as const;
export type PauseCategory = (typeof PAUSE_CATEGORIES)[number];

export const PAUSE_KINDS = ["TASK_PAUSE", "FOCUS_INTERRUPT"] as const;
export type PauseKind = (typeof PAUSE_KINDS)[number];

export const PAUSE_RESOLUTIONS = ["RESUMED", "RESCHEDULED", "CANCELLED"] as const;
export type PauseResolution = (typeof PAUSE_RESOLUTIONS)[number];

/** Persian labels — single source of truth for server and client. */
export const PAUSE_CATEGORY_LABELS: Record<PauseCategory, string> = {
  PERSONAL: "شخصی",
  TECHNICAL: "فنی",
  RESOURCE_MISSING: "کمبود منابع",
  NEW_PRIORITY: "اولویت جدید",
  ENERGY: "انرژی و تمرکز",
  OTHER: "سایر",
};

export const PAUSE_RESOLUTION_LABELS: Record<PauseResolution, string> = {
  RESUMED: "از سر گرفته شد",
  RESCHEDULED: "زمان‌بندی مجدد",
  CANCELLED: "لغوشده با دلیل",
};

export const PAUSE_KIND_LABELS: Record<PauseKind, string> = {
  TASK_PAUSE: "توقف وظیفه",
  FOCUS_INTERRUPT: "وقفهٔ تمرکز",
};
