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

export async function setAgentMode(userId: string, mode: AgentMode, ip?: string) {
  const settings = await db.userSettings.upsert({ where: { userId }, create: { userId }, update: {} });
  requireNotKilled(settings);
  const previous = parseAgentMode(settings.agentMode);
  const updated = await db.userSettings.update({ where: { userId }, data: { agentMode: mode } });
  await writeAudit({
    userId,
    action: "agent.mode_changed",
    entity: "UserSettings",
    entityId: updated.id,
    meta: { from: previous, to: mode },
    ip,
  });
  return { mode, previous };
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

/** Explicit re-arm: clears the fuse (and any stale tick lease) in one atomic write. */
export async function rearmAgent(userId: string, mode: AgentMode, ip?: string) {
  const settings = await db.userSettings.upsert({ where: { userId }, create: { userId }, update: {} });
  const frozen = settings.agentKillReason || KILL_DEFAULT_REASON;
  const updated = await db.userSettings.update({
    where: { userId },
    data: { agentMode: mode, agentKilledAt: null, agentKillReason: "", agentPreviousMode: "", agentTickLeaseAt: null },
  });
  await writeAudit({
    userId,
    action: "agent.rearmed",
    entity: "UserSettings",
    entityId: updated.id,
    meta: { mode, clearedReason: frozen },
    ip,
  });
  return { mode, clearedReason: frozen };
}
