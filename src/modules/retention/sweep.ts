/**
 * Scheduled retention sweep (security-audit fix — bounded, honest data
 * lifecycle for the three UNBOUNDED-GROWTH tables, riding the existing 2h
 * cron heartbeat as its third phase).
 *
 * The audit found three tables that grow forever with no policy:
 *   - RateLimitWindow — stale counter buckets (one row per `${name}:${ip}`
 *     key ever seen) — kept 7 days after their last bump;
 *   - AIRequest — one telemetry row per AI call — kept 90 days;
 *   - Notification — READ notifications are kept 90 days; UNREAD rows are
 *     NEVER auto-deleted (the inbox belongs to the user until they read it).
 *
 * AuditLog is deliberately NOT swept: no explicit product retention policy
 * exists for the audit trail, so nothing is deleted until one is written
 * down and agreed — this module will gain the target only with an explicit
 * policy, never silently.
 *
 * Contract:
 *  - batched: at most RETENTION_BATCH_SIZE ids are selected, then deleted by
 *    id, then again — no giant DELETE scans the whole table in one stroke;
 *  - 0 disables a target (honest "keep forever"), never a fake "0 deleted";
 *  - knobs come from env (RETENTION_*_DAYS) with the defaults above;
 *  - the summary reports real deleted counts per target and is audited
 *    (`retention.sweep`, system-level) verbatim.
 */

import { db } from "@/lib/db";
import { writeAudit } from "@/lib/audit";

/** Rows selected (and deleted) per batch — bounded, no table-wide DELETE. */
export const RETENTION_BATCH_SIZE = 200;

/** Defaults in days. 0 = that target is kept forever (cleanup disabled). */
export const RETENTION_DEFAULTS = {
  rateLimitDays: 7,
  aiRequestDays: 90,
  notificationDays: 90,
} as const;

function daysFromEnv(name: string, fallback: number): number {
  const raw = Number(process.env[name]);
  return Number.isFinite(raw) && raw >= 0 ? Math.floor(raw) : fallback;
}

export interface RetentionTargets {
  rateLimitDays: number;
  aiRequestDays: number;
  notificationDays: number;
}

export function retentionTargetsFromEnv(): RetentionTargets {
  return {
    rateLimitDays: daysFromEnv("RETENTION_RATE_LIMIT_DAYS", RETENTION_DEFAULTS.rateLimitDays),
    aiRequestDays: daysFromEnv("RETENTION_AI_REQUEST_DAYS", RETENTION_DEFAULTS.aiRequestDays),
    notificationDays: daysFromEnv("RETENTION_NOTIFICATION_DAYS", RETENTION_DEFAULTS.notificationDays),
  };
}

export interface RetentionTargetResult {
  target: string;
  enabled: boolean;
  cutoffDays: number;
  deleted: number;
}

export interface RetentionSummary {
  sweptAt: string;
  targets: RetentionTargetResult[];
  totalDeleted: number;
  batches: number;
}

/**
 * One bounded batched purge. Ids are selected first (take batchSize), then
 * deleted by id — the DELETE never scans more than one batch's worth of
 * rows, and a crash between batches leaves a consistent (if partially
 * swept) table that the next heartbeat finishes.
 *
 * Hardening wave 0.27.0: the loop now carries an explicit termination guard
 * — a batch that deletes NOTHING (every selected row vanished concurrently,
 * or a degraded delete path stops matching) ends the purge instead of
 * spinning. Boundedness is now provable, not incidental.
 */
export async function purgeInBatches(
  batchSize: number,
  selectIds: (take: number) => Promise<string[]>,
  deleteIds: (ids: string[]) => Promise<number>
): Promise<{ deleted: number; batches: number }> {
  let deleted = 0;
  let batches = 0;
  for (;;) {
    const ids = await selectIds(batchSize);
    if (ids.length === 0) break;
    const removed = await deleteIds(ids);
    if (removed <= 0) break; // honest guard: this slice is gone or unwritable — never spin
    deleted += removed;
    batches += 1;
    if (ids.length < batchSize) break;
  }
  return { deleted, batches };
}

export async function purgeRateLimitWindows(
  cutoff: Date,
  batchSize: number = RETENTION_BATCH_SIZE
): Promise<{ deleted: number; batches: number }> {
  // NOTE: RateLimitWindow's PRIMARY KEY is `key` (no id column) — selection
  // and deletion go by key.
  return purgeInBatches(
    batchSize,
    (take) =>
      db.rateLimitWindow
        .findMany({ where: { updatedAt: { lt: cutoff } }, select: { key: true }, take })
        .then((rows) => rows.map((r) => r.key)),
    (keys) => db.rateLimitWindow.deleteMany({ where: { key: { in: keys } } }).then((r) => r.count)
  );
}

export async function purgeAIRequests(
  cutoff: Date,
  batchSize: number = RETENTION_BATCH_SIZE
): Promise<{ deleted: number; batches: number }> {
  return purgeInBatches(
    batchSize,
    (take) =>
      db.aIRequest
        .findMany({ where: { createdAt: { lt: cutoff } }, select: { id: true }, take })
        .then((rows) => rows.map((r) => r.id)),
    (ids) => db.aIRequest.deleteMany({ where: { id: { in: ids } } }).then((r) => r.count)
  );
}

export async function purgeReadNotifications(
  cutoff: Date,
  batchSize: number = RETENTION_BATCH_SIZE
): Promise<{ deleted: number; batches: number }> {
  // READ rows only — an unread notification is the user's unattended inbox
  // and is never silently destroyed by a schedule.
  return purgeInBatches(
    batchSize,
    (take) =>
      db.notification
        .findMany({ where: { readAt: { not: null, lt: cutoff } }, select: { id: true }, take })
        .then((rows) => rows.map((r) => r.id)),
    (ids) => db.notification.deleteMany({ where: { id: { in: ids } } }).then((r) => r.count)
  );
}

/**
 * One retention heartbeat. `purge*` collaborators are injectable so tests
 * can prove the summary/audit contract without the DB layer; production
 * uses the real batched purges.
 */
export async function runRetentionSweep(
  opts: {
    now?: Date;
    targets?: RetentionTargets;
    batchSize?: number;
    purgeRateLimit?: (cutoff: Date, batchSize: number) => Promise<{ deleted: number; batches: number }>;
    purgeAIRequest?: (cutoff: Date, batchSize: number) => Promise<{ deleted: number; batches: number }>;
    purgeNotification?: (cutoff: Date, batchSize: number) => Promise<{ deleted: number; batches: number }>;
  } = {}
): Promise<RetentionSummary> {
  const now = opts.now ?? new Date();
  const targets = opts.targets ?? retentionTargetsFromEnv();
  const batchSize = opts.batchSize ?? RETENTION_BATCH_SIZE;

  const definitions: Array<{
    target: string;
    days: number;
    purge: (cutoff: Date, batchSize: number) => Promise<{ deleted: number; batches: number }>;
    cutoffFrom: (days: number) => Date;
  }> = [
    {
      target: "RateLimitWindow",
      days: targets.rateLimitDays,
      purge: opts.purgeRateLimit ?? purgeRateLimitWindows,
      cutoffFrom: (days) => new Date(now.getTime() - days * 86_400_000),
    },
    {
      target: "AIRequest",
      days: targets.aiRequestDays,
      purge: opts.purgeAIRequest ?? purgeAIRequests,
      cutoffFrom: (days) => new Date(now.getTime() - days * 86_400_000),
    },
    {
      target: "Notification(read)",
      days: targets.notificationDays,
      purge: opts.purgeNotification ?? purgeReadNotifications,
      cutoffFrom: (days) => new Date(now.getTime() - days * 86_400_000),
    },
  ];

  const results: RetentionTargetResult[] = [];
  let totalDeleted = 0;
  let batches = 0;

  for (const def of definitions) {
    if (def.days === 0) {
      // Honest "keep forever": the target is reported as disabled, never as 0 deleted.
      results.push({ target: def.target, enabled: false, cutoffDays: 0, deleted: 0 });
      continue;
    }
    const outcome = await def.purge(def.cutoffFrom(def.days), batchSize);
    totalDeleted += outcome.deleted;
    batches += outcome.batches;
    results.push({ target: def.target, enabled: true, cutoffDays: def.days, deleted: outcome.deleted });
  }

  const summary: RetentionSummary = {
    sweptAt: now.toISOString(),
    targets: results,
    totalDeleted,
    batches,
  };

  await writeAudit({
    userId: null,
    action: "retention.sweep",
    entity: "Retention",
    meta: { ...summary },
  });

  return summary;
}
