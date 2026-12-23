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
  syncStaleEscalationReminders,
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
  /** Wave #83 — fresh stale-escalation nudges, their OWN honest counter
   *  (never folded into deadline or pause numbers). */
  escalationRemindersCreated: number;
  quietHoursSkipped: number;
  failures: ReminderSweepFailure[];
  truncated: boolean;
  /** Rotation (security-audit fix): userId the previous sweep stopped after. */
  cursorFrom: string | null;
  /** Rotation: userId this sweep stopped after — null when nothing was truncated. */
  cursorTo: string | null;
  /** Rotation: true when this batch wrapped around to the beginning. */
  wrapped: boolean;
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
      // Wave #83 — a task with ANY failed strategy attempt is an escalation
      // REMINDER candidate. This is deliberately the WIDE filter (bounded by
      // the same maxUsers batch): the per-user sync is the precise one — it
      // re-derives the real guard and only nudges genuinely stale escalations.
      {
        strategyAttempts: {
          some: { outcome: "FAILED" },
        },
      },
    ],
  };
}

/**
 * One heartbeat over every candidate user. `listCandidates`/`countCandidates`/
 * `loadProfiles`/`sync` are injectable so tests can prove quiet-hour skips,
 * truncation and failure isolation without mocking the DB layer;
 * `readCursor`/`writeCursor` are injectable for the rotation (security-audit
 * fix — the SAME rotation contract as the agent sweep, sharing the one
 * fairness problem and its documented cure; the reminder sweep uses its OWN
 * ServerConfig key so the two heartbeats rotate independently).
 */
export const REMINDER_SWEEP_CURSOR_KEY = "reminder.sweep.lastUserId";

export async function readReminderSweepCursor(): Promise<string | null> {
  const row = await db.serverConfig.findUnique({ where: { key: REMINDER_SWEEP_CURSOR_KEY }, select: { value: true } });
  return row?.value || null;
}

/**
 * Hardening wave 0.27.0 — the SAME compare-and-set contract as the agent
 * sweep's cursor (see writeAgentSweepCursorCas): the advance only lands when
 * the stored cursor is STILL the value this sweep started from; a concurrent
 * sweep winning the race makes this write a no-op so the rotation can never
 * be dragged backward by a slower straggler.
 */
export async function writeReminderSweepCursorCas(
  value: string | null,
  expected: string | null
): Promise<boolean> {
  if (!value) {
    if (expected === null) return true;
    const deleted = await db.serverConfig.deleteMany({
      where: { key: REMINDER_SWEEP_CURSOR_KEY, value: expected },
    });
    return deleted.count > 0;
  }
  if (expected === null) {
    try {
      await db.serverConfig.create({ data: { key: REMINDER_SWEEP_CURSOR_KEY, value } });
      return true;
    } catch {
      return false; // another sweep created it first — we lost the race
    }
  }
  const updated = await db.serverConfig.updateMany({
    where: { key: REMINDER_SWEEP_CURSOR_KEY, value: expected },
    data: { value },
  });
  return updated.count > 0;
}

export async function runReminderSweep(
  opts: {
    now?: Date;
    maxUsers?: number;
    sync?: SyncFn;
    pauseSync?: SyncFn;
    escalationSync?: SyncFn;
    listCandidates?: () => Promise<ReminderSweepCandidate[]>;
    countCandidates?: () => Promise<number>;
    loadProfiles?: (userIds: string[]) => Promise<Map<string, ReminderSweepProfile>>;
    readCursor?: () => Promise<string | null>;
    writeCursor?: (value: string | null) => Promise<void | boolean>;
  } = {}
): Promise<ReminderSweepSummary> {
  const now = opts.now ?? new Date();
  const maxUsers = opts.maxUsers ?? REMINDER_SWEEP_MAX_USERS;
  const sync: SyncFn =
    opts.sync ?? ((userId, at) => syncDeadlineReminders(userId, at));
  const pauseSync: SyncFn =
    opts.pauseSync ?? ((userId, at) => syncStalePauseReminders(userId, at));
  const escalationSync: SyncFn =
    opts.escalationSync ?? ((userId, at) => syncStaleEscalationReminders(userId, at));
  const readCursor = opts.readCursor ?? readReminderSweepCursor;
  const cursorFrom = await readCursor();
  // Production default: the CAS write bound to the cursor value THIS sweep
  // read — the injected test writers keep their 1-arg signature.
  const writeCursor = opts.writeCursor ?? ((value: string | null) => writeReminderSweepCursorCas(value, cursorFrom));

  const where = reminderCandidateWhere(now.getTime());
  let wrapped = false;
  const listCandidates =
    opts.listCandidates ??
    (async () => {
      // Resume AFTER the last processed user (rotation — see the agent sweep).
      const head = await db.task.findMany({
        where: cursorFrom ? { ...where, userId: { gt: cursorFrom } } : where,
        distinct: ["userId"],
        orderBy: { userId: "asc" },
        take: maxUsers,
        select: { userId: true },
      });
      if (!cursorFrom || head.length >= maxUsers) return head;
      // Wrap-around: fill the rest of the batch from the beginning of the
      // order — the earliest users get their next turn only after everyone
      // else got one. No user is ever permanently last.
      const rest = await db.task.findMany({
        where: { ...where, userId: { lte: cursorFrom } },
        distinct: ["userId"],
        orderBy: { userId: "asc" },
        take: maxUsers - head.length,
        select: { userId: true },
      });
      wrapped = rest.length > 0;
      return [...head, ...rest];
    });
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
    escalationRemindersCreated: 0,
    quietHoursSkipped: 0,
    failures: [],
    truncated: candidates > rows.length,
    cursorFrom,
    cursorTo: null,
    wrapped,
  };

  // Wave #83 — the per-user syncs are INDEPENDENT of each other (each reads
  // its own ledger slice), so they now run in PARALLEL with per-sync failure
  // isolation: one sync's error lands in `failures` verbatim and can never
  // mask or cancel the others. This is the same topology fix that wave #79
  // gave the report path (recorded telemetry: the /api/agent/tick +
  // /api/notifications exceededCpu cluster) — fewer wall-clock roundtrips,
  // identical output, no sequential read returns to the hot path.
  const runSync = async (label: string, fn: () => Promise<{ created: number }>): Promise<{ created: number } | { error: string }> => {
    try {
      return await fn();
    } catch (error) {
      // The DEADLINE error keeps its exact prior shape (no prefix — the
      // documented contract pinned by the isolation test); the pause and
      // escalation errors carry their own labels for honest disambiguation.
      const base = errorMessage(error);
      return { error: label ? `${label}: ${base}` : base };
    }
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
      const [deadlineRes, pauseRes, escalationRes] = await Promise.all([
        runSync("", () => sync(row.userId, now.getTime())),
        runSync("pause", () => pauseSync(row.userId, now.getTime())),
        runSync("escalation", () => escalationSync(row.userId, now.getTime())),
      ]);
      // `synced` keeps its EXACT prior meaning: the deadline sync completing
      // without a throw. A failed deadline sync lands in failures with its
      // EXACT prior message shape (no label — the documented contract) and
      // does NOT count as synced; the parallel pause/escalation syncs carry
      // their own labeled errors so a mixed failure is never ambiguous.
      if ("created" in deadlineRes) {
        summary.synced += 1;
        summary.remindersCreated += deadlineRes.created;
      } else {
        summary.failures.push({ userId: row.userId, error: deadlineRes.error });
      }
      // Wave #80 — the pause ledger's own sync, its own honest counter:
      // a pause nudge is NEVER folded into the deadline number.
      if ("created" in pauseRes) {
        summary.pauseRemindersCreated += pauseRes.created;
      } else {
        summary.failures.push({ userId: row.userId, error: pauseRes.error });
      }
      // Wave #83 — the escalation ledger's own sync, its own honest counter:
      // an escalation nudge is NEVER folded into the deadline or pause numbers.
      if ("created" in escalationRes) {
        summary.escalationRemindersCreated += escalationRes.created;
      } else {
        summary.failures.push({ userId: row.userId, error: escalationRes.error });
      }
    } catch (error) {
      summary.failures.push({ userId: row.userId, error: errorMessage(error) });
    }
  }

  // Rotation bookkeeping (same contract as the agent sweep): advance the
  // cursor only when this batch had to leave candidates behind; a full batch
  // resets the rotation so the next sweep starts from the top.
  // Hardening wave 0.27.0: the advance is the CAS write — a lost race against
  // a concurrent sweep is logged honestly and the rotation self-heals next
  // heartbeat instead of moving backward.
  summary.cursorTo = summary.truncated && rows.length > 0 ? rows[rows.length - 1]!.userId : null;
  const advanced = await writeCursor(summary.cursorTo);
  if (advanced === false) {
    console.error(
      "[reminder-sweep] cursor moved by a concurrent sweep — rotation advance skipped this run (self-heals next heartbeat)"
    );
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
      escalationRemindersCreated: summary.escalationRemindersCreated,
      quietHoursSkipped: summary.quietHoursSkipped,
      truncated: summary.truncated,
      failures: summary.failures,
      cursorFrom: summary.cursorFrom,
      cursorTo: summary.cursorTo,
      wrapped: summary.wrapped,
    },
  });

  return summary;
}
