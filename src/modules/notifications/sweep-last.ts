/**
 * Read side of the scheduled reminder sweep (wave #78 — «آخرین یادآور
 * زمان‌بندی‌شده»).
 *
 * Wave #76's sweep writes ONE system audit row per run
 * (`notifications.sweep`, userId null) — and the general audit reader is
 * strictly user-scoped, so that row was invisible to the product surface.
 * This module is the shaped, privacy-safe reader: any authenticated user
 * may see the SYSTEM's last sweep, exactly like /api/ai/status shows the
 * system-wide AI ledger. The privacy line is hard, though:
 *   - the requesting user sees THEIR OWN failure entries verbatim;
 *   - other users' failures appear ONLY as an honest count — no userIds,
 *     no error text, no identities ever leave the server.
 *
 * Honesty contract: no row → «available: false»; a row whose meta cannot
 * be parsed → «readable: false» (never invented numbers); staleness past
 * the 2h heartbeat + slack is flagged, not hidden.
 */

import { db } from "@/lib/db";
import { withTimeout, DB_QUERY_TIMEOUT_MS } from "@/lib/db-timeout";

export const SWEEP_AUDIT_ACTION = "notifications.sweep";

/** Heartbeat is every 2h — past 150 minutes the run is honestly flagged late. */
export const SWEEP_STALE_MINUTES = 150;

export interface ReminderSweepLastView {
  /** A sweep row exists at all. */
  available: boolean;
  /** The row's meta JSON was readable (writeAudit always writes valid JSON). */
  readable: boolean;
  sweptAt: string | null;
  ageMinutes: number | null;
  /** ageMinutes > SWEEP_STALE_MINUTES — shown honestly, never hidden. */
  stale: boolean;
  candidates: number | null;
  synced: number | null;
  remindersCreated: number | null;
  /** Wave #80 — fresh stale-pause nudges of that sweep, additive & honest. */
  pauseRemindersCreated: number | null;
  quietHoursSkipped: number | null;
  truncated: boolean | null;
  /** The requesting user's OWN failure entries, verbatim error text. */
  myFailures: string[];
  /** Others' failures as a bare count — identities never cross this boundary. */
  otherFailuresCount: number | null;
  totalFailures: number | null;
}

const EMPTY_VIEW: ReminderSweepLastView = {
  available: false,
  readable: false,
  sweptAt: null,
  ageMinutes: null,
  stale: false,
  candidates: null,
  synced: null,
  remindersCreated: null,
  pauseRemindersCreated: null,
  quietHoursSkipped: null,
  truncated: null,
  myFailures: [],
  otherFailuresCount: null,
  totalFailures: null,
};

function numOrNull(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

/**
 * Pure shaping of the newest sweep audit row for ONE requesting user —
 * deterministic and unit-testable; the DB only supplies the raw row.
 */
export function shapeLastSweep(
  row: { createdAt: Date; meta: string } | null,
  userId: string,
  now: Date
): ReminderSweepLastView {
  if (!row) return { ...EMPTY_VIEW, myFailures: [] };

  let meta: Record<string, unknown> = {};
  try {
    const parsed = JSON.parse(row.meta) as unknown;
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      meta = parsed as Record<string, unknown>;
    } else {
      return { ...EMPTY_VIEW, available: true, readable: false, sweptAt: row.createdAt.toISOString() };
    }
  } catch {
    return { ...EMPTY_VIEW, available: true, readable: false, sweptAt: row.createdAt.toISOString() };
  }

  const sweptIso =
    typeof meta.sweptAt === "string" && !Number.isNaN(Date.parse(meta.sweptAt))
      ? meta.sweptAt
      : row.createdAt.toISOString();
  const sweptMs = Date.parse(sweptIso);
  const ageMinutes = Number.isFinite(sweptMs)
    ? Math.max(0, Math.floor((now.getTime() - sweptMs) / 60_000))
    : null;

  // Privacy boundary: only the requesting user's own failures pass through,
  // and only their error text — never a userId. An entry without error text
  // is not provably a failure and is never counted (honest numbers only).
  const rawFailures = Array.isArray(meta.failures) ? meta.failures : [];
  const myFailures: string[] = [];
  let otherFailures = 0;
  for (const item of rawFailures) {
    if (item && typeof item === "object" && !Array.isArray(item)) {
      const f = item as Record<string, unknown>;
      if (typeof f.error === "string" && f.error.trim()) {
        if (f.userId === userId) {
          myFailures.push(f.error.slice(0, 200));
        } else {
          otherFailures += 1;
        }
      }
    }
  }

  const totalFailures = myFailures.length + otherFailures;

  return {
    available: true,
    readable: true,
    sweptAt: sweptIso,
    ageMinutes,
    stale: ageMinutes !== null ? ageMinutes > SWEEP_STALE_MINUTES : false,
    candidates: numOrNull(meta.candidates),
    synced: numOrNull(meta.synced),
    remindersCreated: numOrNull(meta.remindersCreated),
    pauseRemindersCreated: numOrNull(meta.pauseRemindersCreated),
    quietHoursSkipped: numOrNull(meta.quietHoursSkipped),
    truncated: typeof meta.truncated === "boolean" ? meta.truncated : null,
    myFailures,
    otherFailuresCount: totalFailures > 0 ? otherFailures : null,
    totalFailures: totalFailures > 0 ? totalFailures : null,
  };
}

/** Live read for GET /api/notifications/sweep/last (the route owns auth). */
export async function loadLastReminderSweep(userId: string, now: Date = new Date()): Promise<ReminderSweepLastView> {
  const row = await withTimeout(
    db.auditLog.findFirst({
      where: { action: SWEEP_AUDIT_ACTION, userId: null },
      orderBy: { createdAt: "desc" },
      select: { createdAt: true, meta: true },
    }),
    DB_QUERY_TIMEOUT_MS,
    "sweep-last:read"
  );
  return shapeLastSweep(row, userId, now);
}
