/**
 * Scheduled agent sweep (wave #71 — «ضربان زمان‌بندی‌شدهٔ ایجنت»).
 *
 * Wave #69 shipped the agent as a POLL-driven operator: the tick ran only
 * while the user had the agent page open. This module adds the missing half
 * of «اختیار و هدایت کارها و وظایف را به دست بگیرد»: a scheduled heartbeat
 * that assesses every active agent user even when no page is open.
 *
 * Guardrails are NOT re-implemented here — the sweep reuses the wave-69
 * engine verbatim, so quiet hours, the daily auto-action cap, the persistent
 * kill-switch fuse and the audit trail all still apply PER USER. The sweep
 * only decides WHO is eligible (any active level — OBSERVER..SUPERVISOR —
 * fuse not blown) and runs * each tick in isolation: one user's failure never aborts the others.
 *
 * Honesty contract:
 *  - no invented work: recommendations come from the deterministic scorer;
 *  - no invented success: failures are returned per-user and one system
 *    audit row (`agent.sweep`) records the exact summary;
 *  - no silent truncation: when more candidates exist than the bounded
 *    batch, `truncated: true` says so — and the batch ORDER (least-recently
 *    ticked first, never-ticked first) makes "the next heartbeat picks them
 *    up" actually TRUE: the LRU rotation serves every eligible user within
 *    a bounded number of heartbeats. The old `orderBy userId asc` returned
 *    the SAME first-N users forever and starved the rest.
 */

import { db } from "@/lib/db";
import { writeAudit } from "@/lib/audit";
import { agentTick, type AgentTickResult } from "@/modules/agent/engine";
import { ACTIVE_AGENT_MODES } from "@/lib/agent-prefs";

/** Every 2 hours the cron fires; a bounded batch keeps one sweep cheap. */
export const AGENT_SWEEP_MAX_USERS = 100;

/** Header that carries the sweep secret from the cron handler to the route. */
export const SWEEP_SECRET_HEADER = "x-agent-sweep-secret";

/** Minimum honest secret length — a weak/empty secret disables the sweep instead. */
export const SWEEP_SECRET_MIN_LENGTH = 16;

export interface AgentSweepCandidate {
  userId: string;
  timezone: string;
}

export interface AgentSweepFailure {
  userId: string;
  error: string;
}

export interface AgentSweepSummary {
  sweptAt: string;
  candidates: number;
  ticked: number;
  quietHoursSkipped: number;
  killedEncountered: number;
  autoActions: number;
  failures: AgentSweepFailure[];
  truncated: boolean;
}

type SweepTickFn = (userId: string, opts: { tz: string }) => Promise<AgentTickResult>;

function errorMessage(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error);
  return raw.length > 200 ? `${raw.slice(0, 199)}…` : raw;
}

/** The sweep gate — configured when a secret of honest strength exists. */
export function sweepSecretConfigured(secret: string | undefined): boolean {
  return typeof secret === "string" && secret.length >= SWEEP_SECRET_MIN_LENGTH;
}

/**
 * Constant-time secret comparison — the sweep endpoint is reachable on the
 * public URL, so header presentation must not leak the value by timing.
 * Everything about a short/unset secret is already decided by
 * sweepSecretConfigured; the compare itself only runs on equal lengths.
 */
export function sweepSecretMatches(
  expected: string | undefined,
  presented: string | null | undefined
): boolean {
  if (!sweepSecretConfigured(expected) || !presented) return false;
  if (presented.length !== expected!.length) return false;
  let diff = 0;
  for (let i = 0; i < expected!.length; i++) {
    diff |= presented.charCodeAt(i) ^ expected!.charCodeAt(i);
  }
  return diff === 0;
}

/**
 * One heartbeat over every eligible user. `listCandidates`/`countCandidates`
 * and `tick` are injectable so tests can prove truncation and failure
 * isolation without mocking the DB layer; production uses the defaults.
 */
export async function runAgentSweep(
  opts: {
    now?: Date;
    maxUsers?: number;
    tick?: SweepTickFn;
    listCandidates?: () => Promise<AgentSweepCandidate[]>;
    countCandidates?: () => Promise<number>;
  } = {}
): Promise<AgentSweepSummary> {
  const now = opts.now ?? new Date();
  const maxUsers = opts.maxUsers ?? AGENT_SWEEP_MAX_USERS;
  const tick = opts.tick ?? ((userId, o) => agentTick(userId, { ...o, now }));

  const where = { agentMode: { in: [...ACTIVE_AGENT_MODES] }, agentKilledAt: null };
  const listCandidates =
    opts.listCandidates ??
    (async () =>
      db.userSettings.findMany({
        where,
        select: { userId: true, timezone: true },
        // Fair rotation (hardening wave): least-recently ticked FIRST —
        // never-ticked users (NULL sorts first in SQLite ASC) are served
        // immediately, and the batch tail rotates forward every heartbeat
        // because each tick stamps agentLastTickAt. No userId-order
        // starvation, no cursor state to carry.
        orderBy: [{ agentLastTickAt: "asc" }, { userId: "asc" }],
        take: maxUsers,
      }));
  const countCandidates =
    opts.countCandidates ??
    (async () => db.userSettings.count({ where }));

  const [rows, candidates] = await Promise.all([listCandidates(), countCandidates()]);

  const summary: AgentSweepSummary = {
    sweptAt: now.toISOString(),
    candidates,
    ticked: 0,
    quietHoursSkipped: 0,
    killedEncountered: 0,
    autoActions: 0,
    failures: [],
    truncated: candidates > rows.length,
  };

  for (const row of rows) {
    try {
      const result = await tick(row.userId, { tz: row.timezone || "UTC" });
      summary.ticked += 1;
      if (result.skipped.quietHours) summary.quietHoursSkipped += 1;
      if (result.killed) summary.killedEncountered += 1;
      summary.autoActions += result.autoActions.length;
    } catch (error) {
      summary.failures.push({ userId: row.userId, error: errorMessage(error) });
    }
  }

  await writeAudit({
    userId: null,
    action: "agent.sweep",
    entity: "AgentSweep",
    meta: {
      sweptAt: summary.sweptAt,
      candidates: summary.candidates,
      ticked: summary.ticked,
      quietHoursSkipped: summary.quietHoursSkipped,
      killedEncountered: summary.killedEncountered,
      autoActions: summary.autoActions,
      truncated: summary.truncated,
      failures: summary.failures,
    },
  });

  return summary;
}
