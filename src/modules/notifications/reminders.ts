/**
 * Deadline reminders (decision #43) — the notification system's one ambient
 * flow, kept deliberately quiet.
 *
 * Contract (all inherited from the notification layer's DNA):
 *  - Best-effort: `syncDeadlineReminders` NEVER throws — the bell polling a
 *    broken reminder sync still gets its list, just without fresh reminders.
 *  - Idempotent: one task → one reminder. Dedupe key is (userId, type,
 *    relatedId=taskId) via an indexed lookup, so re-polling never duplicates.
 *  - Bounded: at most MAX_REMINDERS_PER_SYNC new rows per sync; queries take
 *    at most SCAN_TAKE candidates. No unbounded scans on the hot bell path.
 *  - Honest: done/cancelled tasks never nag; overdue tasks get ONE overdue
 *    notice, not a daily drumbeat.
 */

import { db } from "@/lib/db";
import {
  notifyUser,
  taskDueSoonNotification,
  taskOverdueNotification,
} from "@/lib/notifications";

/** Tasks due within this horizon notify once (decision #43: 48 hours). */
export const REMINDER_WINDOW_HOURS = 48;
/** Hard cap on fresh reminder rows per sync — the bell must stay fast. */
export const MAX_REMINDERS_PER_SYNC = 5;
/** Candidate scan bound per query (tasks). */
const SCAN_TAKE = 10;

const OPEN_STATUSES = ["TODO", "IN_PROGRESS", "BLOCKED", "REVIEW"] as const;

async function alreadyNotified(
  userId: string,
  type: string,
  relatedId: string
): Promise<boolean> {
  const existing = await db.notification.findFirst({
    where: { userId, type, relatedId },
    select: { id: true },
  });
  return existing !== null;
}

/**
 * Create missing deadline reminders for the user. Called from the
 * notifications GET before listing (opening the bell is also a sync
 * trigger) AND from the scheduled reminder sweep (wave #76), so reminders
 * materialize — and ride the wave-#74 phone push — even when no page is
 * open. No throws, no duplicates.
 *
 * Returns the honest count of NEW rows this sync created ({ created: 0 }
 * when nothing was due or everything was already notified) so the sweep's
 * summary never invents work.
 */
export async function syncDeadlineReminders(
  userId: string,
  now: number = Date.now()
): Promise<{ created: number }> {
  try {
    const dueUpper = now + REMINDER_WINDOW_HOURS * 3_600_000;

    const [dueSoon, overdue] = await Promise.all([
      db.task.findMany({
        where: {
          userId,
          status: { in: [...OPEN_STATUSES] },
          dueDate: { gte: new Date(now), lte: new Date(dueUpper) },
        },
        orderBy: { dueDate: "asc" },
        take: SCAN_TAKE,
        select: { id: true, title: true, dueDate: true },
      }),
      db.task.findMany({
        where: {
          userId,
          status: { in: [...OPEN_STATUSES] },
          dueDate: { lt: new Date(now) },
        },
        orderBy: { dueDate: "desc" },
        take: SCAN_TAKE,
        select: { id: true, title: true, dueDate: true },
      }),
    ]);

    let created = 0;
    for (const task of [...dueSoon, ...overdue]) {
      if (created >= MAX_REMINDERS_PER_SYNC) break;
      if (!task.dueDate) continue;
      const type = task.dueDate.getTime() >= now ? "TASK_DUE_SOON" : "TASK_OVERDUE";
      if (await alreadyNotified(userId, type, task.id)) continue;
      const copy =
        type === "TASK_DUE_SOON"
          ? taskDueSoonNotification(task.title, task.dueDate, now)
          : taskOverdueNotification(task.title, task.dueDate);
      await notifyUser(userId, { ...copy, relatedId: task.id });
      created += 1;
    }
    return { created };
  } catch (error) {
    console.error("[reminders] deadline reminder sync failed (best-effort):", error);
    return { created: 0 };
  }
}
