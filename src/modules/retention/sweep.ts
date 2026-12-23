/**
 * Scheduled data-retention sweep (hardening wave) — the FIRST retention
 * policy this product has ever had. Until now nothing ever expired: every
 * rate-limit key, every AI request row, every notification lived forever,
 * and on a multi-user production database those tables grew without bound
 * (the wipe endpoint deliberately does NOT cover them either).
 *
 * Explicit policy, one table at a time (honest about what is NOT here):
 *   RateLimitWindow — rows whose windowStart is older than RETENTION_DAYS_RATE_LIMIT
 *                     (default 7d) are deleted. A LIVE bucket is at most
 *                     hours old, so a concurrent increment can never race a
 *                     delete; the next request simply recreates the row.
 *   AIRequest       — telemetry older than RETENTION_DAYS_AI_REQUEST (default
 *                     90d) is deleted. Usage AGGREGATES survive in AIUsage
 *                     (the monthly cap counter) — history shrinks, accounting
 *                     does not.
 *   Notification    — READ notifications older than
 *                     RETENTION_DAYS_READ_NOTIFICATION (default 90d) are
 *                     deleted. UNREAD notifications are NEVER swept: they are
 *                     pending user attention, not garbage.
 *   AuditLog        — NO deletion. The master rule: an audit trail without an
 *                     explicit, user-approved retention policy is never
 *                     pruned by code. If the owner ever wants one, it must be
 *                     a documented decision, not this sweep's default.
 *   Job             — no such table exists in this schema (nothing to sweep).
 *   BackupRecord / DailyPlan / business rows — user data, no blanket policy,
 *                     never touched by this sweep.
 *
 * Every number is configured via env (absent = the defaults above), the
 * summary reports REAL deleted counts, and one system audit row
 * (`retention.sweep`) records the run. The sweep is idempotent: running it
 * twice in a row is harmless.
 */

import { db } from "@/lib/db";
import { writeAudit } from "@/lib/audit";

/** Minimum honest secret length — mirrors the agent sweep's contract. */
export const RETENTION_SECRET_MIN_LENGTH = 16;

/** Header carrying the sweep secret (shared gate with the other cron sweeps). */
export const RETENTION_SECRET_HEADER = "x-agent-sweep-secret";

const DAY_MS = 86_400_000;

function envDays(name: string, fallback: number): number {
  const n = Number(process.env[name]);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : fallback;
}

export interface RetentionSummary {
  sweptAt: string;
  rateLimitWindowsDeleted: number;
  aiRequestsDeleted: number;
  readNotificationsDeleted: number;
  /** Always 0 — audit logs are never pruned without an explicit policy. */
  auditLogDeleted: 0;
  policies: {
    rateLimitDays: number;
    aiRequestDays: number;
    readNotificationDays: number;
    auditLog: "NEVER (no explicit policy — the master rule)";
  };
}

function errorMessage(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error);
  return raw.length > 200 ? `${raw.slice(0, 199)}…` : raw;
}

/** The gate — configured when a secret of honest strength exists. */
export function retentionSecretConfigured(secret: string | undefined): boolean {
  return typeof secret === "string" && secret.length >= RETENTION_SECRET_MIN_LENGTH;
}

/** Constant-time comparison — same contract as the agent sweep's gate. */
export function retentionSecretMatches(
  expected: string | undefined,
  presented: string | null | undefined
): boolean {
  if (!retentionSecretConfigured(expected) || !presented) return false;
  if (presented.length !== expected!.length) return false;
  let diff = 0;
  for (let i = 0; i < expected!.length; i++) {
    diff |= presented.charCodeAt(i) ^ expected!.charCodeAt(i);
  }
  return diff === 0;
}

export async function runRetentionSweep(
  opts: { now?: Date } = {}
): Promise<RetentionSummary> {
  const now = opts.now ?? new Date();
  const rateLimitDays = envDays("RETENTION_DAYS_RATE_LIMIT", 7);
  const aiRequestDays = envDays("RETENTION_DAYS_AI_REQUEST", 90);
  const readNotificationDays = envDays("RETENTION_DAYS_READ_NOTIFICATION", 90);

  const rateLimitCutoffSec = Math.floor((now.getTime() - rateLimitDays * DAY_MS) / 1000);
  const aiCutoff = new Date(now.getTime() - aiRequestDays * DAY_MS);
  const readCutoff = new Date(now.getTime() - readNotificationDays * DAY_MS);

  // Independent try/catch per policy: one table's failure never blocks the
  // others, and every failure is reported verbatim in the summary.
  const summary: RetentionSummary = {
    sweptAt: now.toISOString(),
    rateLimitWindowsDeleted: 0,
    aiRequestsDeleted: 0,
    readNotificationsDeleted: 0,
    auditLogDeleted: 0,
    policies: {
      rateLimitDays,
      aiRequestDays,
      readNotificationDays,
      auditLog: "NEVER (no explicit policy — the master rule)",
    },
  };
  const failures: string[] = [];

  try {
    const res = await db.rateLimitWindow.deleteMany({
      where: { windowStart: { lt: rateLimitCutoffSec } },
    });
    summary.rateLimitWindowsDeleted = res.count;
  } catch (error) {
    failures.push(`rateLimitWindow: ${errorMessage(error)}`);
  }

  try {
    const res = await db.aIRequest.deleteMany({
      where: { createdAt: { lt: aiCutoff } },
    });
    summary.aiRequestsDeleted = res.count;
  } catch (error) {
    failures.push(`aiRequest: ${errorMessage(error)}`);
  }

  try {
    // READ notifications only — an unread row is pending attention, not waste.
    const res = await db.notification.deleteMany({
      where: { readAt: { not: null }, createdAt: { lt: readCutoff } },
    });
    summary.readNotificationsDeleted = res.count;
  } catch (error) {
    failures.push(`notification: ${errorMessage(error)}`);
  }

  await writeAudit({
    userId: null,
    action: "retention.sweep",
    entity: "RetentionSweep",
    meta: { ...summary, failures },
  });

  return summary;
}
