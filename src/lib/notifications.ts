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
  "TASK_DUE_SOON",
  "TASK_OVERDUE",
  "PAUSE_STALE",
  "ESCALATION_STALE",
  "SYSTEM",
] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

/** Reader-UI icon/label mapping (client mirrors this mapping). */
export const NOTIFICATION_TYPE_LABELS: Record<NotificationType, string> = {
  IDEA_MERGED: "ادغام ایده‌ها",
  IDEA_SCORED: "امتیاز ایده",
  OPPORTUNITY_SAVED: "فرصت درآمدی",
  TASK_DUE_SOON: "ددلاین نزدیک",
  TASK_OVERDUE: "وظیفه عقب‌افتاده",
  PAUSE_STALE: "توقف فرسوده",
  ESCALATION_STALE: "تصمیم معلق فرسوده",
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
  /** Entity this row belongs to (e.g. taskId) — dedupe key for reminders. */
  relatedId?: string;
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
    // Wave #86 — the scoring surface is the «هوشمندی ایده‌ها» tab of /ideas.
    linkUrl: "/ideas?tab=scoring",
  };
}

export function opportunitySavedNotification(opportunityTitle: string): NotifyCopy {
  return {
    type: "OPPORTUNITY_SAVED",
    title: "فرصت درآمدی جدید ثبت شد",
    body: `«${opportunityTitle}» به رادار فرصت‌های درآمدی اضافه شد؛ برای بررسی و اقدام بازش کنید.`,
    // Wave #86 — opportunities are the second tab of /finance.
    linkUrl: "/finance?tab=opportunities",
  };
}

/** Honest coarse due label — «امروز» / «فردا» / «در N روز» — no fake precision. */
export function dueSoonLabelFa(dueDate: Date, now: number): string {
  const hours = Math.max(0, Math.round((dueDate.getTime() - now) / 3_600_000));
  if (hours < 24) return hours <= 1 ? "کمتر از یک ساعت دیگر" : `حدود ${hours} ساعت دیگر`;
  const days = Math.round(hours / 24);
  return days === 1 ? "فردا" : `در ${days} روز`;
}

/** Task due within the reminder window — fires once per task (relatedId dedupe). */
export function taskDueSoonNotification(
  taskTitle: string,
  dueDate: Date,
  now: number = Date.now()
): NotifyCopy {
  return {
    type: "TASK_DUE_SOON",
    title: "ددلاین نزدیک است",
    body: `«${taskTitle}» ${dueSoonLabelFa(dueDate, now)} موعد دارد؛ اگر در مسیر است، روی آن تمرکز کن.`,
    linkUrl: "/tasks",
  };
}

/** Task past its due date and still open — one honest nudge, not nagging. */
export function taskOverdueNotification(taskTitle: string, dueDate: Date): NotifyCopy {
  return {
    type: "TASK_OVERDUE",
    title: "وظیفه از موعد گذشته است",
    body: `«${taskTitle}» از موعدش (${new Intl.DateTimeFormat("fa-IR", { dateStyle: "medium" }).format(dueDate)}) گذشته و هنوز باز است؛ برنامهٔ امروز را با آن هم‌تراز کن یا موعد را صادقانه جابه‌جا کن.`,
    linkUrl: "/tasks",
  };
}

/**
 * Wave #80 — a stale OPEN pause (past PAUSE_STALE_HOURS) asks the user to
 * decide its fate. One nudge per pause record (relatedId dedupe); the copy
 * carries the user's OWN recorded reason back to them — the ledger's whole
 * point: a pause is never silent and never forgotten.
 */
export function pauseStaleNotification(
  taskTitle: string,
  reason: string,
  pausedHours: number
): NotifyCopy {
  return {
    type: "PAUSE_STALE",
    title: "توقف فرسوده — تعیین تکلیف",
    body: `«${taskTitle}» حدود ${pausedHours} ساعت متوقف مانده است (دلیل ثبت‌شده: ${reason}). سراغش برو: از سر بگیر، زمان‌بندی کن یا صادقانه لغوش کن — در دفتر توقف‌ها.`,
    // Wave #86 — the pause ledger is the second tab of /adaptive.
    linkUrl: "/adaptive?tab=pauses",
  };
}

/**
 * Wave #83 — an OPEN escalation (the derived human-review state crossed,
 * no fresh human decision yet) older than escalationStaleHours asks the
 * user to decide. The engine NEVER decides on its own — this reminder is
 * the honest twin of pauseStaleNotification: it asks, it never acts. The
 * dedupe key carries the escalation-window stamp (the last human decision
 * or the oldest crossing failure), so a fresh decision re-opening the
 * window allows a fresh nudge — one per window, never a drumbeat.
 */
export function escalationStaleNotification(
  taskTitle: string,
  failedStrategies: number,
  staleHours: number
): NotifyCopy {
  return {
    type: "ESCALATION_STALE",
    title: "تصمیم معلق فرسوده — نوبت شماست",
    body: `«${taskTitle}»: ${failedStrategies} راهبرد مستقل شکست خورده و مرز تصمیم انسانی عبور شده است — حدود ${staleHours} ساعت است که بی‌تصمیم مانده. هیچ اقدام خودکاری انجام نمی‌شود؛ تصمیم در «اجرا و یادگیری» با شماست.`,
    linkUrl: "/adaptive",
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
 *
 * Wave #74: a successfully written row also rides a real Web Push message to
 * every subscribed device (fan-out best-effort by contract — never throws,
 * never fakes delivery, never blocks the notifying flow beyond bounded sends).
 */
export async function notifyUser(userId: string, copy: NotifyCopy): Promise<void> {
  const linkUrl = copy.linkUrl?.trim();
  let created = false;
  try {
    await db.notification.create({
      data: {
        userId,
        type: copy.type,
        title: clamp(copy.title, MAX_TITLE),
        body: clamp(copy.body ?? "", MAX_BODY),
        linkUrl: linkUrl && linkUrl.startsWith("/") ? linkUrl.slice(0, MAX_LINK) : null,
        relatedId: copy.relatedId?.trim() ? copy.relatedId.trim() : null,
      },
    });
    created = true;
  } catch (error) {
    console.error("[notifications] failed to write notification:", error);
  }
  if (created) {
    try {
      const { fanOutPush } = await import("@/lib/push-fanout");
      await fanOutPush(userId, {
        title: clamp(copy.title, MAX_TITLE),
        body: clamp(copy.body ?? "", MAX_BODY),
        link: linkUrl && linkUrl.startsWith("/") ? linkUrl : undefined,
        tag: copy.relatedId?.trim() ? `${copy.type}:${copy.relatedId.trim()}` : copy.type,
      });
    } catch (error) {
      // fanOutPush is already never-throwing; this guard keeps the contract
      // bullet-proof even if the dynamic import itself fails.
      console.error("[notifications] push fan-out crashed (honest, non-fatal):", error);
    }
  }
}
