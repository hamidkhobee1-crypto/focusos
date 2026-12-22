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
 * only decides WHO is eligible (mode ≥ ADVISOR, fuse not blown) and runs
 * each tick in isolation: one user's failure never aborts the others.
 *
 * Honesty contract:
 *  - no invented work: recommendations come from the deterministic scorer;
 *  - no invented success: failures are returned per-user and one system
 *    audit row (`agent.sweep`) records the exact summary;
 *  - no silent truncation: when more candidates exist than the bounded
 *    batch, `truncated: true` says so — the next heartbeat picks them up.
 */

import { db } from "@/lib/db";
import { writeAudit } from "@/lib/audit";
import { AGENT_LEGACY_MODE_ALIASES } from "@/lib/agent-prefs";
import { agentTick, type AgentTickResult } from "@/modules/agent/engine";

/** Every 2 hours the cron fires; a bounded batch keeps one sweep cheap. */
export const AGENT_SWEEP_MAX_USERS = 100;

/**
 * Modes the heartbeat may assess — OFF users chose silence and are never
 * touched. OBSERVER is deliberately excluded: the tier performs ZERO writes
 * (no telemetry, no notifications), so a scheduled tick for it would burn a
 * read batch and leave nothing durable behind — an open page gives the
 * OBSERVER user its live status via the ordinary poll instead. The legacy
 * "PILOT" stored value matches through the canonical alias map at parse
 * time (agent-prefs.ts), so old rows stay candidates for the sweep.
 */
export const ACTIVE_AGENT_MODES = ["ADVISOR", "COPILOT", "OPERATOR", "SUPERVISOR"] as const;

/** Header that carries the sweep secret from the cron handler to the route. */
export const SWEEP_SECRET_HEADER = "x-agent-sweep-secret";

/** Minimum honest secret length — a weak/empty secret disables the sweep instead. */
export const SWEEP_SECRET_MIN_LENGTH = 16;

/**
 * Security-audit fix — sweep fairness cursor. The old sweep took the FIRST
 * maxUsers rows ordered by userId, so with more candidates than the batch
 * the SAME first users were swept every run while the rest were starved
 * forever ("truncated: true" claimed "the next heartbeat picks them up" —
 * it never did, the query was identical every time). The rotation stores
 * the last processed userId in ServerConfig: each sweep resumes AFTER it,
 * wraps around to the beginning when it reaches the end, and the cursor is
 * cleared whenever a batch covers every candidate (nothing left behind =
 * nothing to resume).
 */
export const AGENT_SWEEP_CURSOR_KEY = "agent.sweep.lastUserId";

export async function readAgentSweepCursor(): Promise<string | null> {
  const row = await db.serverConfig.findUnique({
    where: { key: AGENT_SWEEP_CURSOR_KEY },
    select: { value: true },
  });
  return row?.value || null;
}

export async function writeAgentSweepCursor(value: string | null): Promise<void> {
  if (!value) {
    await db.serverConfig.deleteMany({ where: { key: AGENT_SWEEP_CURSOR_KEY } });
    return;
  }
  await db.serverConfig.upsert({
    where: { key: AGENT_SWEEP_CURSOR_KEY },
    create: { key: AGENT_SWEEP_CURSOR_KEY, value },
    update: { value },
  });
}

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
  /** Rotation: the userId the previous sweep stopped after (null = from the top). */
  cursorFrom: string | null;
  /** Rotation: the userId this sweep stopped after — null when nothing was truncated. */
  cursorTo: string | null;
  /** Rotation: true when this batch wrapped around to the beginning of the order. */
  wrapped: boolean;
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
 * isolation without mocking the DB layer; `readCursor`/`writeCursor` are
 * injectable for the same reason (rotation). Production uses the defaults.
 */
export async function runAgentSweep(
  opts: {
    now?: Date;
    maxUsers?: number;
    tick?: SweepTickFn;
    listCandidates?: () => Promise<AgentSweepCandidate[]>;
    countCandidates?: () => Promise<number>;
    readCursor?: () => Promise<string | null>;
    writeCursor?: (value: string | null) => Promise<void>;
  } = {}
): Promise<AgentSweepSummary> {
  const now = opts.now ?? new Date();
  const maxUsers = opts.maxUsers ?? AGENT_SWEEP_MAX_USERS;
  const tick = opts.tick ?? ((userId, o) => agentTick(userId, { ...o, now }));
  const readCursor = opts.readCursor ?? readAgentSweepCursor;
  const writeCursor = opts.writeCursor ?? writeAgentSweepCursor;

  // Stored legacy values ("PILOT"…) must match TOO — the DB WHERE cannot
  // run the canonical alias map, so the legacy keys are included here
  // explicitly and the engine normalizes them per tick.
  const where = {
    agentMode: { in: [...ACTIVE_AGENT_MODES, ...Object.keys(AGENT_LEGACY_MODE_ALIASES)] },
    agentKilledAt: null,
  };
  const cursorFrom = await readCursor();

  let wrapped = false;
  const listCandidates =
    opts.listCandidates ??
    (async () => {
      // Resume AFTER the last processed user — the users the previous batch
      // had to leave behind are now FIRST in line.
      const head = await db.userSettings.findMany({
        where: cursorFrom ? { ...where, userId: { gt: cursorFrom } } : where,
        select: { userId: true, timezone: true },
        orderBy: { userId: "asc" },
        take: maxUsers,
      });
      // Wrap-around: the rotation reached the end of the userId order and the
      // batch still has room — fill it from the beginning (the users the
      // earliest sweeps processed get their NEXT turn only after everyone
      // else got one). No user is ever permanently last.
      if (!cursorFrom || head.length >= maxUsers) return head;
      const rest = await db.userSettings.findMany({
        where: { ...where, userId: { lte: cursorFrom } },
        select: { userId: true, timezone: true },
        orderBy: { userId: "asc" },
        take: maxUsers - head.length,
      });
      wrapped = rest.length > 0;
      return [...head, ...rest];
    });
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
    cursorFrom,
    cursorTo: null,
    wrapped,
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

  // Rotation bookkeeping: advance the cursor only when this batch had to
  // leave candidates behind (that is the starvation case the cursor exists
  // for). A full batch resets the rotation — the next sweep starts from the
  // top, exactly like the pre-cursor behavior when nothing is truncated.
  summary.cursorTo = summary.truncated && rows.length > 0 ? rows[rows.length - 1]!.userId : null;
  await writeCursor(summary.cursorTo);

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
      cursorFrom: summary.cursorFrom,
      cursorTo: summary.cursorTo,
      wrapped: summary.wrapped,
    },
  });

  return summary;
}
