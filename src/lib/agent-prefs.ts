/**
 * AI Agent preferences (wave #69 — «ایجنت هوشمند»): pure, node-testable
 * parsing of the account-level agent state stored on UserSettings —
 * the active mode, the bounded JSON prefs, and the emergency kill-switch
 * fuse fields. The API returns the RAW strings exactly like focus-prefs.ts,
 * and this module is the single safe parser for them.
 *
 * Honest degradation: anything invalid/empty falls back to the safe contract
 * (mode OFF, default prefs, no goal invented, never fabricated). A corrupted
 * row can never silently re-activate the agent — the ONLY path to a mode
 * other than OFF is an explicit, validated, audited request.
 */

/**
 * The agent permission ladder (hardening wave). OFF is the master switch —
 * nothing happens, ever. The five levels are strictly increasing capability:
 *   OBSERVER   — assessment only; zero business writes, zero pushes.
 *   ADVISOR    — + recommendations and deadline-warning notifications.
 *   COPILOT    — + real proposals: PLAN_ENSURED becomes a PENDING AgentAction
 *                the user explicitly approves or rejects (server-side truth,
 *                audited — the old "client-side confirmation" claim is gone).
 *   OPERATOR   — + auto-execution of the allowlisted actions within caps
 *                (the legacy PILOT behavior; legacy rows migrated 1:1).
 *   SUPERVISOR — OPERATOR + drains its own APPROVED/PENDING proposal backlog
 *                automatically when the same guardrails pass (the level that
 *                "supervises" its own queue).
 * parseAgentMode still maps a stray legacy "PILOT" to OPERATOR at read-time
 * (defense in depth beside the data migration).
 */
export const AGENT_MODES = ["OFF", "OBSERVER", "ADVISOR", "COPILOT", "OPERATOR", "SUPERVISOR"] as const;
export type AgentMode = (typeof AGENT_MODES)[number];

/** Legacy mode strings that carry stored meaning; mapped at read-time. */
export const LEGACY_AGENT_MODE_MAP: Record<string, AgentMode> = {
  PILOT: "OPERATOR",
};

/** Levels the sweep heartbeat may assess — OFF users chose silence and are never touched. */
export const ACTIVE_AGENT_MODES = ["OBSERVER", "ADVISOR", "COPILOT", "OPERATOR", "SUPERVISOR"] as const;

/** Hard upper bound on agent auto-actions per day — the user may set 1..50. */
export const AGENT_MAX_ACTIONS_LIMIT = 50;
export const AGENT_MAX_ACTIONS_DEFAULT = 6;

export interface AgentPrefs {
  /** Bounded daily budget for AUTO (mutating) actions; recommendations never count. */
  maxActionsPerDay: number;
  /** Local hour 0..23 in the user tz when quiet hours start (inclusive). */
  quietStartHour: number;
  /** Local hour 0..23 when quiet hours end (exclusive). Equal start/end = quiet hours disabled. */
  quietEndHour: number;
}

export const AGENT_PREFS_DEFAULT: AgentPrefs = {
  maxActionsPerDay: AGENT_MAX_ACTIONS_DEFAULT,
  quietStartHour: 23,
  quietEndHour: 6,
};

export function parseAgentMode(raw: string | null | undefined): AgentMode {
  if (typeof raw === "string") {
    if ((AGENT_MODES as readonly string[]).includes(raw)) return raw as AgentMode;
    // Legacy rows (pre-ladder): the data migration already rewrote PILOT,
    // this read-time map is the second line of defense for stray strings.
    const legacy = LEGACY_AGENT_MODE_MAP[raw];
    if (legacy) return legacy;
  }
  return "OFF";
}

/**
 * Parse the stored agentPrefs JSON string. Invalid JSON or out-of-range
 * fields fall back field-by-field to the defaults (honest: a broken
 * quiet-hour value never silently disables the whole budget).
 */
export function parseAgentPrefs(raw: string | null | undefined): AgentPrefs {
  let candidate: unknown = raw;
  if (typeof candidate === "string") {
    try {
      candidate = JSON.parse(candidate);
    } catch {
      return { ...AGENT_PREFS_DEFAULT };
    }
  }
  if (candidate === null || typeof candidate !== "object" || Array.isArray(candidate)) {
    return { ...AGENT_PREFS_DEFAULT };
  }
  const obj = candidate as Record<string, unknown>;
  const num = (v: unknown, def: number, min: number, max: number): number => {
    if (typeof v !== "number" || !Number.isInteger(v) || v < min || v > max) return def;
    return v;
  };
  return {
    maxActionsPerDay: num(obj.maxActionsPerDay, AGENT_PREFS_DEFAULT.maxActionsPerDay, 1, AGENT_MAX_ACTIONS_LIMIT),
    quietStartHour: num(obj.quietStartHour, AGENT_PREFS_DEFAULT.quietStartHour, 0, 23),
    quietEndHour: num(obj.quietEndHour, AGENT_PREFS_DEFAULT.quietEndHour, 0, 23),
  };
}

/** Local wall-clock hour (0..23) in an IANA timezone. */
export function hourInTz(date: Date, tz: string): number {
  try {
    const hh = new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", hour12: false }).format(date);
    const h = Number(hh);
    return Number.isInteger(h) && h >= 0 && h <= 23 ? h : date.getUTCHours();
  } catch {
    return date.getUTCHours();
  }
}

/**
 * Quiet hours: the agent makes NO pushes between quietStartHour (inclusive)
 * and quietEndHour (exclusive), handling wrap-around (23 → 6). Equal start
 * and end disables the window entirely (the user's explicit choice).
 */
export function isQuietHour(prefs: AgentPrefs, localHour: number): boolean {
  if (prefs.quietStartHour === prefs.quietEndHour) return false;
  if (prefs.quietStartHour < prefs.quietEndHour) {
    return localHour >= prefs.quietStartHour && localHour < prefs.quietEndHour;
  }
  // wrap-around window (e.g. 23 → 6)
  return localHour >= prefs.quietStartHour || localHour < prefs.quietEndHour;
}

/**
 * Daily auto-action counter reset: the stored count only applies to the
 * stored day; a new tz-day always starts fresh. Pure so the engine and the
 * tests share the exact same reset rule.
 */
export function resolveActionsCount(storedDate: string, storedCount: number, today: string): number {
  if (typeof storedDate !== "string" || storedDate !== today) return 0;
  if (typeof storedCount !== "number" || !Number.isInteger(storedCount) || storedCount < 0) return 0;
  return storedCount;
}
