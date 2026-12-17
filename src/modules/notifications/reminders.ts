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
  pauseStaleNotification,
  escalationStaleNotification,
} from "@/lib/notifications";
import { deriveTaskGuard, escalationStaleHoursFromSettings } from "@/modules/execution/attempts";

/** Tasks due within this horizon notify once (decision #43: 48 hours). */
export const REMINDER_WINDOW_HOURS = 48;
/** Hard cap on fresh reminder rows per sync — the bell must stay fast. */
export const MAX_REMINDERS_PER_SYNC = 5;
/** Candidate scan bound per query (tasks). */
const SCAN_TAKE = 10;

/**
 * Wave #80 — an OPEN pause older than this asks the user to decide its fate
 * (the review's «اگر وظیفه‌ای مدت زیادی متوقف مانده، سیستم باید آن را به
 * کاربر یادآوری کند و از او تعیین تکلیف بخواهد»). One nudge per pause
 * record, never a daily drumbeat — the record's own resolution clears it.
 */
export const PAUSE_STALE_HOURS = 72;
/** Hard cap on fresh stale-pause rows per sync (added to the deadline cap). */
export const MAX_PAUSE_REMINDERS_PER_SYNC = 3;

/**
 * Wave #83 — an OPEN escalation (the derived human-review state crossed,
 * no fresh human decision yet) older than the user's escalationStaleHours
 * asks the user to decide. The threshold is per-user and 0 means the
 * reminder is honestly OFF.
 */
export const MAX_ESCALATION_REMINDERS_PER_SYNC = 3;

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

/**
 * Wave #80 — stale-pause reminders, same DNA as the deadline sync:
 * best-effort (never throws), idempotent (dedupe on userId+type+relatedId
 * = the pause record id), bounded (scan + per-sync caps), honest (only OPEN
 * records past the threshold; the copy carries the user's own recorded
 * reason). Resolving the record silences the nudge — a resolved record is
 * never nagged, a re-created pause is a new record and a new nudge.
 */
export async function syncStalePauseReminders(
  userId: string,
  now: number = Date.now()
): Promise<{ created: number }> {
  try {
    const staleCutoff = new Date(now - PAUSE_STALE_HOURS * 3_600_000);
    const staleRecords = await db.pauseRecord.findMany({
      where: { userId, resolvedAt: null, pausedAt: { lt: staleCutoff } },
      orderBy: { pausedAt: "asc" },
      take: SCAN_TAKE,
      select: {
        id: true,
        reason: true,
        pausedAt: true,
        task: { select: { title: true } },
      },
    });

    let created = 0;
    for (const record of staleRecords) {
      if (created >= MAX_PAUSE_REMINDERS_PER_SYNC) break;
      if (await alreadyNotified(userId, "PAUSE_STALE", record.id)) continue;
      const pausedHours = Math.max(
        1,
        Math.floor((now - record.pausedAt.getTime()) / 3_600_000)
      );
      await notifyUser(
        userId,
        // relatedId = the pause record id — the dedupe key. Without it the
        // nudge would fire every heartbeat (the integration test pinned this).
        { ...pauseStaleNotification(record.task.title, record.reason.slice(0, 80), pausedHours), relatedId: record.id }
      );
      created += 1;
    }
    return { created };
  } catch (error) {
    console.error("[reminders] stale-pause reminder sync failed (best-effort):", error);
    return { created: 0 };
  }
}

/**
 * Wave #83 — stale-escalation reminders, same DNA as the deadline and
 * stale-pause syncs: best-effort (never throws), idempotent (dedupe on
 * userId + type + relatedId = a WINDOW stamp, not just the task id),
 * bounded (scan + per-sync caps), honest (only tasks whose DERIVED guard
 * says the human-review line is crossed; staleFor = since the window
 * opened, i.e. the last human decision or — with none — the oldest
 * crossing failure). The reminder ASKS for a decision; it never makes one,
 * never mutates the task, and a fresh human decision (CONTINUE_NEW_ROUND
 * included) legitimately opens a new window with a new dedupe key.
 *
 * escalationStaleHours = 0 means the reminder is honestly OFF — an absent
 * nudge is recorded, never a fabricated "no stale escalations".
 */
export async function syncStaleEscalationReminders(
  userId: string,
  now: number = Date.now()
): Promise<{ created: number }> {
  try {
    const settings = await db.userSettings.findUnique({ where: { userId } });
    const staleHours = escalationStaleHoursFromSettings(settings);
    if (staleHours <= 0) return { created: 0 };

    const failedRows = await db.strategyAttempt.findMany({
      where: { userId, outcome: "FAILED" },
      orderBy: { startedAt: "desc" },
      take: 200,
      select: { taskId: true },
    });
    const taskIds = Array.from(new Set(failedRows.map((r) => r.taskId))).slice(0, SCAN_TAKE);
    if (taskIds.length === 0) return { created: 0 };

    const taskRows = await db.task.findMany({
      where: { userId, id: { in: taskIds } },
      select: { id: true, title: true },
    });

    let created = 0;
    for (const taskId of taskIds) {
      if (created >= MAX_ESCALATION_REMINDERS_PER_SYNC) break;
      const taskRow = taskRows.find((t) => t.id === taskId);
      if (!taskRow) continue;
      const guard = await deriveTaskGuard(db, userId, taskId);
      if (!guard.escalateReached) continue;
      const windowRows = guard.lastDecisionAt ? guard.failedClustersSinceDecision : guard.failedClustersAllTime;
      const stamps = windowRows.flatMap((c) =>
        c.attempts.map((a) => (a.endedAt && a.endedAt.getTime() > 0 ? a.endedAt.getTime() : now))
      );
      if (stamps.length === 0) continue;
      const staleAt = Math.min(...stamps);
      const staleForHours = Math.max(1, Math.floor((now - staleAt) / 3_600_000));
      if (staleForHours < staleHours) continue;
      // Dedupe on the WINDOW, not the task: a fresh human decision opens a
      // fresh window (new stamp) and thereby allows one honest new nudge.
      const relatedId = `escalation-${taskId}-${new Date(staleAt).toISOString()}`;
      if (await alreadyNotified(userId, "ESCALATION_STALE", relatedId)) continue;
      await notifyUser(
        userId,
        {
          ...escalationStaleNotification(
            taskRow.title,
            guard.failedClustersSinceDecision.length,
            staleForHours
          ),
          relatedId,
        }
      );
      created += 1;
    }
    return { created };
  } catch (error) {
    console.error("[reminders] stale-escalation reminder sync failed (best-effort):", error);
    return { created: 0 };
  }
}
