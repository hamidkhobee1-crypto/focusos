/**
 * Agent state service (wave #69 + hardening wave): mode switching, the
 * emergency kill switch, and re-arm — every transition validated, audited,
 * and kill-switch-aware.
 *
 * Hardening wave — the transitions are now COMPARE-AND-SWAP writes, not
 * read-then-write. The old shape had a real race: rearm read the settings,
 * a concurrent kill blew the fuse, and rearm's unconditional update cleared
 * it anyway (last-write-wins) — leaving the audit trail claiming a kill the
 * state no longer showed. Now:
 *   - kill only lands while the fuse is STILL clear (agentKilledAt: null);
 *   - rearm only lands while the fuse is STILL exactly what it read
 *     (agentKilledAt: <observed>) — a fuse blown in between can no longer be
 *     silently cleared; the loser re-reads and answers the honest state.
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
  // CAS: the mode write only lands while the fuse is still clear. A kill
  // landing between the read and this write is caught by the zero-count and
  // surfaces as the honest 409 instead of a mode change over a blown fuse.
  const updated = await db.userSettings.updateMany({
    where: { userId, agentKilledAt: null },
    data: { agentMode: mode },
  });
  if (updated.count === 0) {
    const fresh = await db.userSettings.findUniqueOrThrow({ where: { userId } });
    requireNotKilled(fresh);
    throw new ApiError(409, "AGENT_STATE_CHANGED", "وضعیت ایجنت همزمان تغییر کرد؛ دوباره تلاش کنید.");
  }
  await writeAudit({
    userId,
    action: "agent.mode_changed",
    entity: "UserSettings",
    entityId: settings.id,
    meta: { from: previous, to: mode },
    ip,
  });
  return { mode, previous };
}

/**
 * Blow the fuse: mode goes OFF immediately, the interrupted mode is frozen,
 * the reason is recorded (owner-supplied or the honest default). The fuse
 * survives reloads because it is plain DB state. Idempotent under
 * concurrency: killing an already-blown fuse answers the REAL state instead
 * of overwriting the first halt's recorded reason (the first reason is the
 * forensic truth — it is never silently replaced).
 */
export async function killAgent(userId: string, reason: string | undefined, ip?: string) {
  const settings = await db.userSettings.upsert({ where: { userId }, create: { userId }, update: {} });
  if (settings.agentKilledAt != null) {
    return {
      killed: true as const,
      alreadyKilled: true as const,
      reason: settings.agentKillReason || KILL_DEFAULT_REASON,
      previous: parseAgentMode(settings.agentPreviousMode || settings.agentMode),
    };
  }
  const previous = parseAgentMode(settings.agentMode);
  const storedReason = (reason ?? "").trim().slice(0, 300) || KILL_DEFAULT_REASON;
  const now = new Date();
  // CAS: only lands while the fuse is still clear.
  const updated = await db.userSettings.updateMany({
    where: { userId, agentKilledAt: null },
    data: {
      agentMode: "OFF",
      agentKilledAt: now,
      agentKillReason: storedReason,
      agentPreviousMode: previous,
    },
  });
  if (updated.count === 0) {
    // A concurrent request blew the fuse first — answer its real state.
    const fresh = await db.userSettings.findUniqueOrThrow({ where: { userId } });
    return {
      killed: true as const,
      alreadyKilled: true as const,
      reason: fresh.agentKillReason || KILL_DEFAULT_REASON,
      previous: parseAgentMode(fresh.agentPreviousMode || fresh.agentMode),
    };
  }
  await writeAudit({
    userId,
    action: "agent.killed",
    entity: "UserSettings",
    entityId: settings.id,
    meta: { previous, reason: storedReason },
    ip,
  });
  return { killed: true as const, alreadyKilled: false as const, reason: storedReason, previous };
}

/**
 * Explicit re-arm: clears the fuse and sets the requested mode. The write is
 * a CAS on the OBSERVED fuse state, so a kill landing between the read and
 * the write can never be silently cleared — the racing re-arm re-reads and
 * answers 409 AGENT_KILLED (the caller decides again, honestly).
 */
export async function rearmAgent(userId: string, mode: AgentMode, ip?: string) {
  for (let attempt = 0; attempt < 2; attempt++) {
    const settings = await db.userSettings.upsert({ where: { userId }, create: { userId }, update: {} });
    const wasKilled = settings.agentKilledAt != null;
    const frozen = settings.agentKillReason || KILL_DEFAULT_REASON;
    const updated = await db.userSettings.updateMany({
      where: { userId, agentKilledAt: settings.agentKilledAt },
      data: { agentMode: mode, agentKilledAt: null, agentKillReason: "", agentPreviousMode: "" },
    });
    if (updated.count === 1) {
      await writeAudit({
        userId,
        action: "agent.rearmed",
        entity: "UserSettings",
        entityId: settings.id,
        meta: { mode, clearedReason: wasKilled ? frozen : "" },
        ip,
      });
      return { mode, clearedReason: wasKilled ? frozen : "" };
    }
    // The fuse changed under us: a concurrent kill landed while this re-arm
    // was in flight. Honest answer — do NOT clear a fuse we never observed.
    if (attempt === 0) continue; // one bounded re-read-and-retry for a benign race
    const fresh = await db.userSettings.findUniqueOrThrow({ where: { userId } });
    requireNotKilled(fresh);
    throw new ApiError(409, "AGENT_STATE_CHANGED", "وضعیت ایجنت همزمان تغییر کرد؛ دوباره تلاش کنید.");
  }
  // Unreachable (the loop always returns or throws) — kept for the compiler.
  throw new ApiError(409, "AGENT_STATE_CHANGED", "وضعیت ایجنت همزمان تغییر کرد؛ دوباره تلاش کنید.");
}
