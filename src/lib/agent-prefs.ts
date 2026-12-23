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
 * Five-tier permission ladder (audit wave 0.26.2 — «پنج سطح مجوز ایجنت»).
 * The old ladder (OFF/ADVISOR/COPILOT/PILOT) is UPGRADED, not replaced —
 * every existing behavior survives at its rung and the stored legacy value
 * "PILOT" keeps working through the alias below (no row is rewritten behind
 * the user's back; old data is never invalid, it is canonically interpreted).
 *
 *   OFF        — nothing happens, ever.
 *   OBSERVER   — the heartbeat runs and the agent REPORTS what it sees
 *                (the briefing), but stays silent otherwise: zero
 *                recommendations, zero writes, zero notifications. The
 *                strictest active tier.
 *   ADVISOR    — OBSERVER + recommendations with reasons (still read-only).
 *   COPILOT    — ADVISOR + one-tap quick actions the user confirms.
 *   OPERATOR   — COPILOT + bounded AUTO actions (ensure the day's plan,
 *                deadline warnings), each logged, capped by prefs. This is
 *                the canonical name of the old PILOT tier — same exact
 *                capability set, clearer name.
 *   SUPERVISOR — OPERATOR + ONE consolidated supervision report per day
 *                (plan progress, overdue work, open risks, strategies
 *                awaiting the user's decision), built ONLY from real rows,
 *                deduped per day and counted against the same daily cap.
 */
export const AGENT_MODES = ["OFF", "OBSERVER", "ADVISOR", "COPILOT", "OPERATOR", "SUPERVISOR"] as const;
export type AgentMode = (typeof AGENT_MODES)[number];

/**
 * Stored values written before the five-tier upgrade. They are read through
 * this alias map and NORMALIZED on the next explicit mode change — an old
 * row never breaks, and the canonical set is what the UI and the engine see.
 */
export const AGENT_LEGACY_MODE_ALIASES: Record<string, AgentMode> = {
  PILOT: "OPERATOR",
};

/** ── Capability matrix — the ONLY authority on what each tier may do. ── */

/** Every tier above OFF runs the heartbeat and receives the assessment. */
export function canAssess(mode: AgentMode): boolean {
  return mode !== "OFF";
}

/** Recommendations with reasons: everything above the silent OBSERVER rung. */
export function canRecommend(mode: AgentMode): boolean {
  return mode === "ADVISOR" || mode === "COPILOT" || mode === "OPERATOR" || mode === "SUPERVISOR";
}

/**
 * One-tap user-confirmed quick actions: COPILOT and above.
 *
 * Documented boundary (wave 0.27.0-C): COPILOT's quick actions are
 * deliberately CLIENT-SIDE confirmations — the tier's value is proposing
 * WITH a visible one-tap button, and the user's tap IS the authorization.
 * There is no server-side quick-action endpoint; the server enforces
 * everything at the tier rungs BELOW (ADVISOR write-nothing) and ABOVE
 * (OPERATOR's auto actions carry the allowlist, audit and daily cap in the
 * engine). Adding a server-executed COPILOT surface would require its own
 * allowlist/audit/cap — a design decision, not a drift, so it is written
 * down here instead of being discovered in an audit.
 */
export function canQuickAction(mode: AgentMode): boolean {
  return mode === "COPILOT" || mode === "OPERATOR" || mode === "SUPERVISOR";
}

/** Bounded AUTO actions (PLAN_ENSURED, DEADLINE_WARNING): OPERATOR and above. */
export function canAutoAction(mode: AgentMode): boolean {
  return mode === "OPERATOR" || mode === "SUPERVISOR";
}

/** The consolidated daily supervision report: SUPERVISOR only. */
export function canSupervise(mode: AgentMode): boolean {
  return mode === "SUPERVISOR";
}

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
    const alias = AGENT_LEGACY_MODE_ALIASES[raw];
    if (alias) return alias;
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
