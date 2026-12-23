/**
 * Agent state service (wave #69): mode switching, the emergency kill switch,
 * and re-arm — every transition validated, audited, and kill-switch-aware.
 *
 * The kill switch is a persistent DB fuse: while agentKilledAt is set, no
 * route may enable any mode except through the explicit re-arm endpoint.
 * The frozen previous mode travels with the fuse so re-arm can honestly show
 * what was interrupted. All messages are Persian, all data real.
 */

import { db } from "@/lib/db";
import { writeAudit } from "@/lib/audit";
import { ApiError } from "@/lib/api/response";
import { parseAgentMode, type AgentMode } from "@/lib/agent-prefs";

/**
 * What the mode API may receive: any canonical tier, or the legacy "PILOT"
 * input alias. The service normalizes BEFORE any write — the canonical
 * five-tier set is the only thing a row ever stores from now on (legacy rows
 * are READ through the alias, never silently rewritten).
 */
export type AgentModeInput = AgentMode | "PILOT";

/** Single normalization point: canonical passes through, PILOT → OPERATOR. */
function canonicalMode(mode: AgentModeInput): AgentMode {
  return parseAgentMode(mode);
}

const KILL_DEFAULT_REASON = "قطع اضطراری توسط کاربر";

export interface AgentStateDTO {
  mode: AgentMode;
  killed: boolean;
  killReason: string;
  killPreviousMode: string;
  killedAt: string | null;
  lastTickAt: string | null;
  actionsUsedToday: number;
  prefsRaw: string; // raw string — parsed safely by src/lib/agent-prefs.ts
}

export async function getAgentState(userId: string, todayIso: string) {
  const settings = await db.userSettings.upsert({ where: { userId }, create: { userId }, update: {} });
  const day = settings.agentActionsDate === todayIso ? settings.agentActionsCount : 0;
  const dto: AgentStateDTO = {
    mode: parseAgentMode(settings.agentMode),
    killed: settings.agentKilledAt != null,
    killReason: settings.agentKillReason ?? "",
    killPreviousMode: settings.agentPreviousMode ?? "",
    killedAt: settings.agentKilledAt ? settings.agentKilledAt.toISOString() : null,
    lastTickAt: settings.agentLastTickAt ? settings.agentLastTickAt.toISOString() : null,
    actionsUsedToday: day,
    prefsRaw: settings.agentPrefs ?? "{}",
  };
  return { state: dto, tz: settings.timezone };
}

function requireNotKilled(settings: { agentKilledAt: Date | null; agentKillReason: string }): void {
  if (settings.agentKilledAt != null) {
    throw new ApiError(
      409,
      "AGENT_KILLED",
      "کلید قطع اضطراری فعال است؛ برای فعال‌سازی مجدد، ابتدا کلید را بازنشانی کنید."
    );
  }
}

export async function setAgentMode(userId: string, mode: AgentModeInput, ip?: string) {
  const settings = await db.userSettings.upsert({ where: { userId }, create: { userId }, update: {} });
  requireNotKilled(settings);
  const previous = parseAgentMode(settings.agentMode);
  const to = canonicalMode(mode);
  const updated = await db.userSettings.update({ where: { userId }, data: { agentMode: to } });
  await writeAudit({
    userId,
    action: "agent.mode_changed",
    entity: "UserSettings",
    entityId: updated.id,
    meta: { from: previous, to, requested: mode },
    ip,
  });
  return { mode: to, previous };
}

/**
 * Blow the fuse: mode goes OFF immediately, the interrupted mode is frozen,
 * the reason is recorded (owner-supplied or the honest default). The fuse
 * survives reloads because it is plain DB state.
 *
 * Security-audit fix: the kill also releases any in-flight tick lease — the
 * emergency stop must not leave the heartbeat slot occupied by a tick it just
 * cancelled (that tick aborts via the engine's fresh fuse re-checks; the
 * lease row is cleared here so the next heartbeat after re-arm starts
 * immediately instead of waiting out the TTL).
 */
export async function killAgent(userId: string, reason: string | undefined, ip?: string) {
  const settings = await db.userSettings.upsert({ where: { userId }, create: { userId }, update: {} });
  // The interrupted tier is frozen in its CANONICAL form — a legacy "PILOT"
  // row reads "OPERATOR" so the whole UI speaks one vocabulary. The raw
  // stored value is never corrupted; it is only canonically interpreted.
  const previous = parseAgentMode(settings.agentMode);
  const storedReason = (reason ?? "").trim().slice(0, 300) || KILL_DEFAULT_REASON;
  const updated = await db.userSettings.update({
    where: { userId },
    data: {
      agentMode: "OFF",
      agentKilledAt: new Date(),
      agentKillReason: storedReason,
      agentPreviousMode: previous,
      agentTickLeaseAt: null,
    },
  });
  await writeAudit({
    userId,
    action: "agent.killed",
    entity: "UserSettings",
    entityId: updated.id,
    meta: { previous, reason: storedReason },
    ip,
  });
  return { killed: true as const, reason: storedReason, previous };
}

/**
 * The compare-and-set primitive behind re-arm (exported so the concurrency
 * contract can be pinned deterministically: a stale expectation — any state
 * other than the row's current one — must lose, never erase).
 *
 * Hardening wave 0.27.0 — the first cut was an unconditional last-writer-wins
 * update whose field set OVERLAPS the kill's: a re-arm whose read happened
 * before a concurrent kill's write would erase the fresh fuse and silently
 * resurrect the agent the user had just emergency-stopped. Now the clear only
 * lands when the row is EXACTLY the state re-arm read; a concurrent kill (or
 * mode change) makes the CAS lose and the caller gets an honest 409 instead
 * of a clobbered emergency stop. Killing itself stays an unconditional write
 * on purpose — the emergency stop is the one transition that must always win,
 * whoever fires it last.
 */
export async function clearAgentFuseCas(
  userId: string,
  expectedKilledAt: Date | null,
  expectedMode: string,
  to: AgentMode
): Promise<boolean> {
  const cleared = await db.userSettings.updateMany({
    where: { userId, agentKilledAt: expectedKilledAt, agentMode: expectedMode },
    data: { agentMode: to, agentKilledAt: null, agentKillReason: "", agentPreviousMode: "", agentTickLeaseAt: null },
  });
  return cleared.count > 0;
}

/** Explicit re-arm: clears the fuse (and any stale tick lease) via the CAS above — one honest 409 when a concurrent transition won instead. */
export async function rearmAgent(userId: string, mode: AgentModeInput, ip?: string) {
  const settings = await db.userSettings.upsert({ where: { userId }, create: { userId }, update: {} });
  const frozen = settings.agentKillReason || KILL_DEFAULT_REASON;
  const to = canonicalMode(mode);
  const cleared = await clearAgentFuseCas(userId, settings.agentKilledAt, settings.agentMode, to);
  if (!cleared) {
    throw new ApiError(
      409,
      "AGENT_STATE_CONCURRENT",
      "وضعیت عامل همزمان تغییر کرده است؛ وضعیت را دوباره بگیرید و تلاش کنید."
    );
  }
  await writeAudit({
    userId,
    action: "agent.rearmed",
    entity: "UserSettings",
    entityId: settings.id,
    meta: { mode: to, requested: mode, clearedReason: frozen },
    ip,
  });
  return { mode: to, clearedReason: frozen };
}
