/**
 * Agent proposal/approval actions (hardening wave) — the REAL approval flow.
 *
 * COPILOT turns the plan-ensure idea into a PENDING AgentAction row; the user
 * explicitly approves or rejects it; OPERATOR/SUPERVISOR execute the same
 * allowlisted action automatically within the same caps. Nothing here invents
 * work: the payload is the deterministic scorer's suggestions, frozen at
 * proposal time. Every transition is a CAS on status (PENDING → EXECUTED /
 * REJECTED), so a double-click approve can never execute twice, and every
 * transition is audited.
 *
 * The item inserts are idempotent by the DailyPlanItem (planId, taskId)
 * unique index: a losing duplicate insert is absorbed as "already planned"
 * and the created count reports the truth.
 */

import { db } from "@/lib/db";
import { ApiError } from "@/lib/api/api-error";
import { writeAudit } from "@/lib/audit";
import { notifyUser } from "@/lib/notifications";
import { dayStringInTz } from "@/lib/time";
import type { Suggestion } from "@/modules/execution/daily-suggest";

/** The ONLY allowlisted action type for now — new types join with tests. */
export const AGENT_ACTION_TYPES = ["PLAN_ENSURED"] as const;
export type AgentActionType = (typeof AGENT_ACTION_TYPES)[number];

export function isPrismaUniqueViolation(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    (error as { code?: unknown }).code === "P2002"
  );
}

interface StoredAction {
  id: string;
  userId: string;
  type: string;
  payloadJson: string;
  status: string;
}

function parseSuggestions(payloadJson: string): Suggestion[] {
  try {
    const parsed: unknown = JSON.parse(payloadJson);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (s): s is Suggestion =>
        typeof s === "object" &&
        s !== null &&
        typeof (s as Suggestion).taskId === "string" &&
        typeof (s as Suggestion).title === "string"
    );
  } catch {
    return [];
  }
}

/**
 * Create the plan items for a set of suggestions, idempotently. The plan row
 * is upserted (race-safe); item inserts absorb P2002 as "already planned".
 * Returns the number of items THIS call actually created.
 */
export async function ensurePlanItems(
  userId: string,
  opts: { today: string; capacityMinutes: number; suggestions: Suggestion[] }
): Promise<{ created: number; planId: string }> {
  const planRow = await db.dailyPlan.upsert({
    where: { userId_date: { userId, date: opts.today } },
    create: { userId, date: opts.today, capacityMinutes: opts.capacityMinutes },
    update: {},
  });
  if (opts.suggestions.length === 0) return { created: 0, planId: planRow.id };
  const results = await Promise.allSettled(
    opts.suggestions.map((s, idx) =>
      db.dailyPlanItem.create({
        data: {
          planId: planRow.id,
          taskId: s.taskId,
          title: s.title,
          plannedMinutes: s.plannedMinutes,
          order: 10 + idx,
          suggestionScore: s.score,
          reasonsJson: JSON.stringify(s.reasons ?? []),
          source: "SYSTEM",
        },
      })
    )
  );
  let created = 0;
  for (const r of results) {
    if (r.status === "fulfilled") {
      created += 1;
      continue;
    }
    // A duplicate insert is the unique guard doing its job (another tick or
    // approval just created the same item) — everything else is a real error.
    if (!isPrismaUniqueViolation(r.reason)) throw r.reason;
  }
  return { created, planId: planRow.id };
}

/**
 * Record a new proposal: a PENDING AgentAction with the exact suggestions
 * frozen, plus ONE in-app notification. The caller (engine) has already
 * claimed the once-per-day proposal slot — this function just writes.
 */
export async function createPlanProposal(
  userId: string,
  opts: { today: string; suggestions: Suggestion[] }
): Promise<string> {
  const action = await db.agentAction.create({
    data: {
      userId,
      type: "PLAN_ENSURED",
      payloadJson: JSON.stringify(opts.suggestions),
      detail: `${opts.suggestions.length} اقدام برای امروز پیشنهاد شد`,
    },
  });
  await notifyUser(userId, {
    type: "SYSTEM",
    title: "پیشنهاد برنامهٔ امروز ایجنت",
    body: `${opts.suggestions.length} اقدام برای برنامهٔ امروز پیشنهاد شده است؛ برای ثبت، تأیید کنید.`,
    linkUrl: "/agent",
    relatedId: `agent-propose-${opts.today}`,
  });
  return action.id;
}

/**
 * Execute a PENDING action of type PLAN_ENSURED. CAS: only a still-PENDING
 * row transitions, so a concurrent double-approve executes exactly once.
 */
export async function executeAgentAction(
  userId: string,
  actionId: string,
  opts: { today: string; capacityMinutes: number; ip?: string; via?: string }
): Promise<{ created: number; executed: boolean }> {
  const action: StoredAction | null = await db.agentAction.findFirst({
    where: { id: actionId, userId },
  });
  if (!action) throw new ApiError(404, "ACTION_NOT_FOUND", "اقدام ایجنت یافت نشد.");
  if (action.type !== "PLAN_ENSURED") {
    throw new ApiError(400, "ACTION_TYPE_NOT_ALLOWED", "این نوع اقدام برای اجرا مجاز نیست.");
  }
  // CAS transition — the winner executes, concurrent callers see executed:false.
  const claimed = await db.agentAction.updateMany({
    where: { id: actionId, userId, status: "PENDING" },
    data: { status: "EXECUTED", decidedAt: new Date(), executedAt: new Date() },
  });
  if (claimed.count === 0) {
    return { created: 0, executed: false };
  }
  const suggestions = parseSuggestions(action.payloadJson);
  const { created } = await ensurePlanItems(userId, {
    today: opts.today,
    capacityMinutes: opts.capacityMinutes,
    suggestions,
  });
  await writeAudit({
    userId,
    action: "agent.action_executed",
    entity: "AgentAction",
    entityId: actionId,
    meta: { type: action.type, created, via: opts.via ?? "approve" },
    ip: opts.ip,
  });
  return { created, executed: true };
}

/** Reject a PENDING action — CAS, audited, reason recorded in the detail. */
export async function rejectAgentAction(
  userId: string,
  actionId: string,
  opts: { ip?: string }
): Promise<{ rejected: boolean }> {
  const claimed = await db.agentAction.updateMany({
    where: { id: actionId, userId, status: "PENDING" },
    data: { status: "REJECTED", decidedAt: new Date() },
  });
  if (claimed.count === 0) return { rejected: false };
  await writeAudit({
    userId,
    action: "agent.action_rejected",
    entity: "AgentAction",
    entityId: actionId,
    meta: {},
    ip: opts.ip,
  });
  return { rejected: true };
}

/**
 * Today string in the user's timezone — the approve/reject routes recompute
 * it server-side (never trust a client-provided day for a mutating write).
 */
export function todayInTz(tz: string, now: Date = new Date()): string {
  return dayStringInTz(now, tz);
}
