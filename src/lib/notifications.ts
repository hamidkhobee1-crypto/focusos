/**
 * In-app notifications (decision #39) — write side.
 *
 * DNA copied from the audit layer: notification writing is best-effort and
 * NEVER throws, so a broken notification can never break the flow that
 * triggered it (merge, score save, opportunity save). The API answers with
 * neutral stored fields; all Persian copy is built here at write time so the
 * stored rows stay simple and the reader renders verbatim text.
 *
 * Notification ≠ spam: only user-initiated, outcome-changing flows notify,
 * and each flow notifies once. No ambient "weekly summary" noise.
 */

import { db } from "@/lib/db";

export const NOTIFICATION_TYPES = [
  "IDEA_MERGED",
  "IDEA_SCORED",
  "OPPORTUNITY_SAVED",
  "SYSTEM",
] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

/** Reader-UI icon/label mapping (client mirrors this mapping). */
export const NOTIFICATION_TYPE_LABELS: Record<NotificationType, string> = {
  IDEA_MERGED: "ادغام ایده‌ها",
  IDEA_SCORED: "امتیاز ایده",
  OPPORTUNITY_SAVED: "فرصت درآمدی",
  SYSTEM: "سیستم",
};

const MAX_TITLE = 160;
const MAX_BODY = 500;
const MAX_LINK = 200;

/** Persian copy of one notification, produced by a ready-made builder. */
export interface NotifyCopy {
  type: NotificationType;
  title: string;
  body: string;
  /** In-app navigation target — must start with "/" (honest internal link). */
  linkUrl?: string;
}

/** Ready-made Persian copy builders — one per notifying flow. */
export function ideaMergedNotification(primaryTitle: string, absorbTitle: string): NotifyCopy {
  return {
    type: "IDEA_MERGED",
    title: "ایده‌ها ادغام شدند",
    body: `«${absorbTitle}» به «${primaryTitle}» ادغام شد؛ ایدهٔ ادغام‌شونده آرشیو شد و تاریخچهٔ آن حفظ شد.`,
    linkUrl: "/ideas",
  };
}

export function ideaScoredNotification(ideaTitle: string, finalScore: number): NotifyCopy {
  return {
    type: "IDEA_SCORED",
    title: "امتیاز ایده ثبت شد",
    body: `امتیاز نهایی «${ideaTitle}» به ${finalScore} از ۱۰۰ رسید.`,
    linkUrl: "/scoring",
  };
}

export function opportunitySavedNotification(opportunityTitle: string): NotifyCopy {
  return {
    type: "OPPORTUNITY_SAVED",
    title: "فرصت درآمدی جدید ثبت شد",
    body: `«${opportunityTitle}» به رادار فرصت‌های درآمدی اضافه شد؛ برای بررسی و اقدام بازش کنید.`,
    linkUrl: "/opportunities",
  };
}

function clamp(value: string, max: number): string {
  const trimmed = value.trim();
  return trimmed.length > max ? `${trimmed.slice(0, max - 1)}…` : trimmed;
}

/**
 * Best-effort creation — mirrors writeAudit's contract (catch-all, honest
 * console error, no rethrow). Copy fields are clamped defensively; the Zod
 * schema on the reader is not consulted here because notifications are
 * internal, not user input.
 */
export async function notifyUser(userId: string, copy: NotifyCopy): Promise<void> {
  const linkUrl = copy.linkUrl?.trim();
  try {
    await db.notification.create({
      data: {
        userId,
        type: copy.type,
        title: clamp(copy.title, MAX_TITLE),
        body: clamp(copy.body ?? "", MAX_BODY),
        linkUrl: linkUrl && linkUrl.startsWith("/") ? linkUrl.slice(0, MAX_LINK) : null,
      },
    });
  } catch (error) {
    console.error("[notifications] failed to write notification:", error);
  }
}
