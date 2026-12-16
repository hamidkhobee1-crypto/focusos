/**
 * Scheduled reminder sweep (wave #76 — «یادآور زمان‌بندی‌شده»).
 *
 * The honest gap this closes: wave #43's deadline reminders only
 * materialized when the user opened the notifications bell
 * (GET /api/notifications → syncDeadlineReminders) — and wave #74's real
 * phone push can only deliver rows that EXIST. So the exact scenario a
 * phone notification exists for (the user away from the app, a deadline
 * approaching) produced nothing: no bell row, no push, silence.
 *
 * This module runs the SAME per-user sync on a schedule — the 2h cron
 * heartbeat calls it right after the agent sweep. Contract:
 *  - Task-centric candidates: users are found through their open tasks
 *    (due within the 48h window or already overdue, distinct userId) — a
 *    user with no relevant task is never touched, no invented work.
 *  - Quiet hours are respected: the user's own tz + the one quiet-hours
 *    setting the product has (the agent prefs window, default 23→6) gates
 *    the sync; a skipped user is counted honestly and the NEXT heartbeat
 *    catches them — the 48h window makes that safe, and dedupe means the
 *    delayed reminder is still one reminder, not a stack.
 *  - Bounded: at most REMINDER_SWEEP_MAX_USERS users per sweep, and each
 *    user's sync keeps its own internal bounds (SCAN_TAKE candidates,
 *    MAX_REMINDERS_PER_SYNC rows).
 *  - Failure isolation: one user's failure never aborts the others; the
 *    per-user error lands in the summary verbatim.
 *  - Honest: the summary counts real created rows only ({ created } from
 *    the sync), truncation is stated, and one system audit row
 *    (`notifications.sweep`) records the exact summary.
 */

import { db } from "@/lib/db";
import { writeAudit } from "@/lib/audit";
import { hourInTz, isQuietHour, parseAgentPrefs } from "@/lib/agent-prefs";
import {
  syncDeadlineReminders,
  syncStalePauseReminders,
  REMINDER_WINDOW_HOURS,
  PAUSE_STALE_HOURS,
} from "@/modules/notifications/reminders";
import type { Prisma } from "@prisma/client";

/** Every 2h the cron fires; a bounded batch keeps one sweep cheap. */
export const REMINDER_SWEEP_MAX_USERS = 100;

/** Product-wide default timezone (matches UserSettings.timezone default). */
const DEFAULT_TIMEZONE = "Asia/Tehran";

export interface ReminderSweepCandidate {
  userId: string;
}

export interface ReminderSweepFailure {
  userId: string;
  error: string;
}

export interface ReminderSweepSummary {
  sweptAt: string;
  candidates: number;
  synced: number;
  remindersCreated: number;
  /** Wave #80 — fresh stale-pause nudges, kept SEPARATE from deadline counts. */
  pauseRemindersCreated: number;
  quietHoursSkipped: number;
  failures: ReminderSweepFailure[];
  truncated: boolean;
}

/** Per-user quiet-hours inputs — tz string + the raw stored agentPrefs JSON. */
export interface ReminderSweepProfile {
  timezone: string;
  agentPrefs: string | null;
}

type SyncFn = (userId: string, now: number) => Promise<{ created: number }>;

function errorMessage(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error);
  return raw.length > 200 ? `${raw.slice(0, 199)}…` : raw;
}

/**
 * The open-task candidate filter — shared verbatim by the production
 * queries so list and count can never disagree about who is eligible.
 * Wave #80: the candidate set gains the pause-ledger branch — a user with
 * a stale OPEN pause record is a candidate even when no task is near a
 * deadline (that user is exactly the one the «تعیین تکلیف» nudge is for).
 */
export function reminderCandidateWhere(now: number): Prisma.TaskWhereInput {
  const dueUpper = now + REMINDER_WINDOW_HOURS * 3_600_000;
  const staleCutoff = new Date(now - PAUSE_STALE_HOURS * 3_600_000);
  return {
    status: { in: ["TODO", "IN_PROGRESS", "BLOCKED", "REVIEW"] },
    OR: [
      { dueDate: { gte: new Date(now), lte: new Date(dueUpper) } },
      { dueDate: { lt: new Date(now) } },
      {
        pauseRecords: {
          some: { resolvedAt: null, pausedAt: { lt: staleCutoff } },
        },
      },
    ],
  };
}

/**
 * One heartbeat over every candidate user. `listCandidates`/`countCandidates`/
 * `loadProfiles`/`sync` are injectable so tests can prove quiet-hour skips,
 * truncation and failure isolation without mocking the DB layer; production
 * uses the defaults.
 */
export async function runReminderSweep(
  opts: {
    now?: Date;
    maxUsers?: number;
    sync?: SyncFn;
    pauseSync?: SyncFn;
    listCandidates?: () => Promise<ReminderSweepCandidate[]>;
    countCandidates?: () => Promise<number>;
    loadProfiles?: (userIds: string[]) => Promise<Map<string, ReminderSweepProfile>>;
  } = {}
): Promise<ReminderSweepSummary> {
  const now = opts.now ?? new Date();
  const maxUsers = opts.maxUsers ?? REMINDER_SWEEP_MAX_USERS;
  const sync: SyncFn =
    opts.sync ?? ((userId, at) => syncDeadlineReminders(userId, at));
  const pauseSync: SyncFn =
    opts.pauseSync ?? ((userId, at) => syncStalePauseReminders(userId, at));

  const where = reminderCandidateWhere(now.getTime());
  const listCandidates =
    opts.listCandidates ??
    (async () =>
      db.task.findMany({
        where,
        distinct: ["userId"],
        orderBy: { userId: "asc" },
        take: maxUsers,
        select: { userId: true },
      }));
  const countCandidates =
    opts.countCandidates ??
    (async () => {
      const groups = await db.task.groupBy({ by: ["userId"], where });
      return groups.length;
    });
  const loadProfiles =
    opts.loadProfiles ??
    (async (userIds: string[]) => {
      const rows = await db.userSettings.findMany({
        where: { userId: { in: userIds } },
        select: { userId: true, timezone: true, agentPrefs: true },
      });
      return new Map(
        rows.map((row) => [
          row.userId,
          { timezone: row.timezone || DEFAULT_TIMEZONE, agentPrefs: row.agentPrefs },
        ])
      );
    });

  const [rows, candidates] = await Promise.all([listCandidates(), countCandidates()]);
  const profiles = await loadProfiles(rows.map((row) => row.userId));

  const summary: ReminderSweepSummary = {
    sweptAt: now.toISOString(),
    candidates,
    synced: 0,
    remindersCreated: 0,
    pauseRemindersCreated: 0,
    quietHoursSkipped: 0,
    failures: [],
    truncated: candidates > rows.length,
  };

  for (const row of rows) {
    try {
      // A user without a settings row gets the schema defaults — honest,
      // deterministic, and identical to what the app would show them.
      const profile = profiles.get(row.userId);
      const tz = profile?.timezone || DEFAULT_TIMEZONE;
      const prefs = parseAgentPrefs(profile?.agentPrefs ?? null);
      if (isQuietHour(prefs, hourInTz(now, tz))) {
        summary.quietHoursSkipped += 1;
        continue;
      }
      const result = await sync(row.userId, now.getTime());
      summary.synced += 1;
      summary.remindersCreated += result.created;
      // Wave #80 — the pause ledger's own sync, its own honest counter:
      // a pause nudge is NEVER folded into the deadline number.
      const pauseResult = await pauseSync(row.userId, now.getTime());
      summary.pauseRemindersCreated += pauseResult.created;
    } catch (error) {
      summary.failures.push({ userId: row.userId, error: errorMessage(error) });
    }
  }

  // writeAudit is never-throwing by its own contract (best-effort) — a
  // broken audit row can never turn a finished sweep into a fake failure.
  await writeAudit({
    userId: null,
    action: "notifications.sweep",
    entity: "ReminderSweep",
    meta: {
      sweptAt: summary.sweptAt,
      candidates: summary.candidates,
      synced: summary.synced,
      remindersCreated: summary.remindersCreated,
      pauseRemindersCreated: summary.pauseRemindersCreated,
      quietHoursSkipped: summary.quietHoursSkipped,
      truncated: summary.truncated,
      failures: summary.failures,
    },
  });

  return summary;
}
