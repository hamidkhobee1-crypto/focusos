/**
 * Daily planner service: ensures a DailyPlan row per (user, day in user tz),
 * generates the top-3 suggestions from REAL open tasks, replaces pending
 * system items on regeneration, supports manual items, rest days, reflections,
 * and moving an unfinished item to tomorrow with a mandatory reason.
 */

import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { ApiError } from "@/lib/api/api-error";
import { dayStringInTz, startOfDayInTz, addDays } from "@/lib/time";
import {
  suggestDailyTasks,
  type Suggestion,
  type SuggestionTask,
} from "@/modules/execution/daily-suggest";
import { buildActionResources, type ActionResource } from "@/modules/execution/action-resources";
import { memoryAdviceForTasks, type TaskMemoryAdvice } from "@/modules/execution/attempts";
import {
  failureIntelligence,
  capacityScaleFor,
} from "@/modules/execution/failure-intelligence";
import { writeAudit } from "@/lib/audit";

async function getUserTz(userId: string): Promise<{ tz: string; capacity: number }> {
  const settings = await db.userSettings.findUnique({ where: { userId } });
  return {
    tz: settings?.timezone ?? "Asia/Tehran",
    capacity: settings?.dailyCapacityMinutes ?? 180,
  };
}

/**
 * Decision #64 — every serialized plan item carries the honest «why» reasons
 * (persisted at generation) plus the read-time «راه انجام» approach and
 * possible-resource links. Pure mapping; the DB shape is unchanged.
 */
type PlanItemRow = {
  title: string;
  reasonsJson: string;
};

interface PlanItemEnrichment {
  reasons: string[];
  approach: string[];
  resources: ActionResource[];
  /**
   * Wave #83 — real strategy-memory advisory chips (avoid/prefer with real
   * sample counts and LOW_SAMPLE/SUFFICIENT labels). Read-only, advisory —
   * it never blocks planning; ABSENT when the task has no closed ledger
   * rows (the honest "no history yet", never a fabricated suggestion).
   */
  memory?: TaskMemoryAdvice;
}

function parseReasons(reasonsJson: string): string[] {
  try {
    const parsed: unknown = JSON.parse(reasonsJson);
    return Array.isArray(parsed) ? parsed.filter((r): r is string => typeof r === "string") : [];
  } catch {
    return [];
  }
}

function enrichItem<T extends PlanItemRow>(item: T): T & PlanItemEnrichment {
  const r = buildActionResources({ title: item.title });
  return {
    ...item,
    reasons: parseReasons(item.reasonsJson),
    approach: r.approach,
    resources: r.resources,
  };
}

function enrichPlan<T extends { items: PlanItemRow[] }>(
  plan: T
): Omit<T, "items"> & { items: Array<T["items"][number] & PlanItemEnrichment> } {
  return { ...plan, items: plan.items.map(enrichItem) };
}

/**
 * Wave #83 — one bounded read per plan view (not per item) attaches the
 * real strategy-memory advice to the items that have a task AND actual
 * closed ledger rows. Read-only: nothing here writes to DailyPlan, blocks
 * an item, or invents history for an empty task — the plan shape is
 * otherwise byte-identical.
 */
async function attachMemoryAdvice<P extends { items: Array<PlanItemRow & { taskId?: string | null }> }>(
  userId: string,
  plan: P
): Promise<P> {
  const taskIds = Array.from(
    new Set(plan.items.map((i) => i.taskId).filter((t): t is string => Boolean(t)))
  );
  if (taskIds.length === 0) return plan;
  const advice = await memoryAdviceForTasks(userId, taskIds);
  if (advice.size === 0) return plan;
  return {
    ...plan,
    items: plan.items.map((item) => {
      const entry = item.taskId ? advice.get(item.taskId) : undefined;
      return entry ? { ...item, memory: entry } : item;
    }),
  };
}

async function ensurePlan(userId: string, tz: string, capacity: number, day: string) {
  const existing = await db.dailyPlan.findUnique({
    where: { userId_date: { userId, date: day } },
    include: { items: { orderBy: { order: "asc" } } },
  });
  if (existing) return existing;
  try {
    return await db.dailyPlan.create({
      data: { userId, date: day, capacityMinutes: capacity },
      include: { items: { orderBy: { order: "asc" } } },
    });
  } catch (error) {
    // Atomicity fix (security audit): check-then-create had a race — two
    // concurrent callers (page + agent engine) both saw no plan and both
    // created one; the loser surfaced an unhandled P2002 as a 500. The
    // @@unique([userId, date]) index is the real authority: the race loser
    // re-reads the winner's row — same plan, zero duplicates, zero 500s,
    // and the retry is SAFE because the read is idempotent by key.
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return db.dailyPlan.findUniqueOrThrow({
        where: { userId_date: { userId, date: day } },
        include: { items: { orderBy: { order: "asc" } } },
      });
    }
    throw error;
  }
}

/**
 * The one P2002 classifier (reconciliation wave 0.27.1-E): the (planId,
 * taskId) unique index is the idempotency authority — a duplicate write is
 * «already planned», never a 500. Only Prisma's known unique-violation code
 * answers true; every other error propagates honestly.
 */
function isPrismaUniqueViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
}

/**
 * Wave 0.27.1 — Failure Intelligence feeds the engine. Before ranking the
 * open tasks, the planner reads the user's OWN cross-source failure ledger
 * (the same module the dashboard card shows — one source of truth) and turns
 * it into two honest adjustments:
 *   1. capacityScale — a day that keeps over-running its declared capacity
 *      (high miss rate over a REAL ledger) is planned to a fraction of it;
 *   2. chronicTasks — tasks planned 3+ days and completed zero times come
 *      back as small slices with their history attached, never silently
 *      dropped.
 * A user with no failure history gets feedback = null and the EXACT classic
 * behavior — the ledger of failures can only make the plan more honest, not
 * different for its own sake. Failures here are absorbed (feedback = null),
 * because plan generation must never break because a reporting query did.
 */
async function failureFeedbackFor(
  userId: string,
  tz: string
): Promise<import("@/modules/execution/daily-suggest").FailureFeedback | null> {
  try {
    const intel = await failureIntelligence(userId, tz, 14);
    const chronicTasks: Record<string, number> = {};
    for (const t of intel.chronicMissedTasks) chronicTasks[t.taskId] = t.missedDays;
    const hasSignal =
      Object.keys(chronicTasks).length > 0 || capacityScaleFor(intel.plans.missRate, intel.plans.planned) < 1;
    if (!hasSignal) return null;
    return {
      capacityScale: capacityScaleFor(intel.plans.missRate, intel.plans.planned),
      missRate: intel.plans.missRate,
      chronicTasks,
    };
  } catch {
    // The failure REPORT failing must never fail the PLAN — honest skip.
    return null;
  }
}

async function openTaskSuggestions(userId: string, tz: string, capacity: number) {
  const today = dayStringInTz(new Date(), tz);
  const [tasks, feedback] = await Promise.all([
    db.task.findMany({
      where: { userId, status: { in: ["TODO", "IN_PROGRESS", "REVIEW"] } },
      include: { milestone: { select: { dueDate: true } } },
    }),
    failureFeedbackFor(userId, tz),
  ]);
  const ids = tasks.map((t) => t.id);
  const deps = ids.length
    ? await db.taskDependency.findMany({
        where: { dependsOnTaskId: { in: ids } },
        include: { task: { select: { status: true } } },
      })
    : [];
  const dependentsCount = new Map<string, number>();
  for (const d of deps) {
    if (["TODO", "IN_PROGRESS", "REVIEW", "BLOCKED"].includes(d.task.status)) {
      dependentsCount.set(d.dependsOnTaskId, (dependentsCount.get(d.dependsOnTaskId) ?? 0) + 1);
    }
  }
  const input: SuggestionTask[] = tasks.map((t) => ({
    id: t.id,
    title: t.title,
    priority: t.priority as SuggestionTask["priority"],
    status: t.status,
    estimatedMinutes: t.estimatedMinutes,
    dueDate: t.dueDate ? t.dueDate.toISOString() : null,
    milestoneDueDate: t.milestone?.dueDate ? t.milestone.dueDate.toISOString() : null,
    dependentsCount: dependentsCount.get(t.id) ?? 0,
  }));
  return {
    result: suggestDailyTasks({ tasks: input, capacityMinutes: capacity, todayIso: today, failureFeedback: feedback ?? undefined }),
    day: today,
  };
}

export async function getPlanForDay(userId: string, day?: string) {
  const { tz, capacity } = await getUserTz(userId);
  const target = day ?? dayStringInTz(new Date(), tz);
  const plan = await ensurePlan(userId, tz, capacity, target);
  return attachMemoryAdvice(userId, enrichPlan(plan));
}

export async function generatePlan(
  userId: string,
  opts: { date?: string; replacePending: boolean },
  ip?: string
) {
  const { tz, capacity } = await getUserTz(userId);
  const target = opts.date ?? dayStringInTz(new Date(), tz);
  const plan = await ensurePlan(userId, tz, capacity, target);
  if (plan.isRestDay) {
    return { plan: await attachMemoryAdvice(userId, enrichPlan(plan)), restDay: true as const, suggestions: [] as Suggestion[] };
  }
  const { result } = await openTaskSuggestions(userId, tz, capacity);
  // Atomicity fix (security audit): the replace-pending path used to delete
  // the old SYSTEM items and then create the new ones in SEPARATE statements
  // — a failure in between left a half-replaced plan (some old items gone,
  // some new items present, nothing to retry safely). One transaction: the
  // plan items move from the old set to the new set as a unit, or not at all.
  await db.$transaction(async (tx) => {
    if (opts.replacePending) {
      await tx.dailyPlanItem.deleteMany({
        where: { planId: plan.id, done: false, source: "SYSTEM" },
      });
    }
    let order = 10;
    for (const s of result.suggestions) {
      try {
        await tx.dailyPlanItem.create({
          data: {
            planId: plan.id,
            taskId: s.taskId,
            title: s.title,
            plannedMinutes: s.plannedMinutes,
            order: order++,
            suggestionScore: s.score,
            // Decision #64 — the engine's honest reasons travel WITH the item.
            reasonsJson: JSON.stringify(s.reasons ?? []),
            source: "SYSTEM",
          },
        });
      } catch (error) {
        // Reconciliation wave 0.27.1-E: with replacePending=false the plan may
        // already hold a row for the same task (a manual add or a moved item) —
        // the (planId, taskId) unique index turns that duplicate into P2002.
        // The honest answer is «already planned», not a 500: absorb the guard's
        // signal and keep filling the rest of the day.
        if (!isPrismaUniqueViolation(error)) throw error;
      }
    }
  });
  await writeAudit({
    userId,
    action: "planner.generated",
    entity: "DailyPlan",
    entityId: plan.id,
    meta: { date: target, suggestions: result.suggestions.length },
    ip,
  });
  const updated = await db.dailyPlan.findUniqueOrThrow({
    where: { userId_date: { userId, date: target } },
    include: { items: { orderBy: { order: "asc" } } },
  });
  return { plan: await attachMemoryAdvice(userId, enrichPlan(updated)), restDay: false as const, suggestions: result.suggestions };
}

export async function addManualItem(
  userId: string,
  input: { date?: string; title: string; plannedMinutes: number; taskId?: string }
) {
  const { tz, capacity } = await getUserTz(userId);
  const target = input.date ?? dayStringInTz(new Date(), tz);
  const plan = await ensurePlan(userId, tz, capacity, target);
  if (plan.isRestDay) {
    throw new ApiError(409, "REST_DAY", "روز استراحت است؛ ابتدا حالت استراحت را خاموش کنید.");
  }
  // Hardening wave 0.27.0: the order is computed from max(order) INSIDE the
  // same transaction that inserts, shrinking the read→write window the old
  // count()+1 left open — two concurrent adds on the same plan no longer
  // deterministically collide on the same order value.
  // Reconciliation wave 0.27.1-E: with the (planId, taskId) unique index a
  // manual add of an ALREADY-planned task is an honest 409 ALREADY_PLANNED —
  // the old behavior silently stacked a second copy of the same work.
  let item;
  try {
    item = await db.$transaction(async (tx) => {
      const agg = await tx.dailyPlanItem.aggregate({
        where: { planId: plan.id },
        _max: { order: true },
      });
      return tx.dailyPlanItem.create({
        data: {
          planId: plan.id,
          title: input.title,
          plannedMinutes: input.plannedMinutes,
          taskId: input.taskId ?? null,
          order: (agg._max.order ?? 0) + 1,
          source: "USER",
        },
      });
    });
  } catch (error) {
    if (input.taskId && isPrismaUniqueViolation(error)) {
      throw new ApiError(409, "ALREADY_PLANNED", "این وظیفه از قبل در برنامهٔ همین روز است.");
    }
    throw error;
  }
  return enrichItem(item);
}

export async function updatePlanItem(
  userId: string,
  itemId: string,
  patch: { done?: boolean; movedReason?: string; plannedMinutes?: number }
) {
  const item = await db.dailyPlanItem.findFirst({
    where: { id: itemId, plan: { userId } },
  });
  if (!item) throw new ApiError(404, "ITEM_NOT_FOUND", "مورد برنامه یافت نشد.");
  const updated = await db.dailyPlanItem.update({
    where: { id: itemId },
    data: {
      ...(patch.done !== undefined ? { done: patch.done, completedAt: patch.done ? new Date() : null } : {}),
      ...(patch.movedReason !== undefined ? { movedReason: patch.movedReason } : {}),
      ...(patch.plannedMinutes !== undefined ? { plannedMinutes: patch.plannedMinutes } : {}),
    },
  });
  return enrichItem(updated);
}

export async function moveItemToTomorrow(userId: string, itemId: string, reason: string) {
  if (!reason.trim()) {
    throw new ApiError(400, "REASON_REQUIRED", "ثبت علت انجام‌نشدن برای انتقال الزامی است.");
  }
  const item = await db.dailyPlanItem.findFirst({
    where: { id: itemId, plan: { userId } },
    include: { plan: true },
  });
  if (!item) throw new ApiError(404, "ITEM_NOT_FOUND", "مورد برنامه یافت نشد.");
  const { tz, capacity } = await getUserTz(userId);
  const nextDay = addDays(item.plan.date, 1);
  const nextPlan = await ensurePlan(userId, tz, capacity, nextDay);
  const src = item;
  // Reconciliation wave 0.27.1-E: repeated moves used to stack DUPLICATE rows
  // in the target day; with the (planId, taskId) unique index that duplicate
  // is now a constraint violation instead of silent double-work. The honest
  // behavior: when the target plan already holds the PENDING row for the same
  // task, UPDATE it with the newest reason instead of stacking a copy (the
  // move deduplicates; nothing is lost, the newest reason wins). A manual
  // (taskId-less) item has no task anchor, so its dedupe matches on source
  // lineage — (source, title, plannedMinutes) within the target plan.
  const targetDuplicate = await db.dailyPlanItem.findFirst({
    where: {
      planId: nextPlan.id,
      done: false,
      ...(src.taskId
        ? { taskId: src.taskId }
        : { taskId: null, source: src.source, title: src.title, plannedMinutes: src.plannedMinutes }),
    },
  });
  const created = await db.$transaction(async (tx) => {
    if (targetDuplicate) {
      // Dedupe path: the target already holds the pending row — update its
      // reason and mark the SOURCE row moved. Zero new rows, honest outcome.
      const updatedTarget = await tx.dailyPlanItem.update({
        where: { id: targetDuplicate.id },
        data: { movedReason: reason.trim() },
      });
      await tx.dailyPlanItem.update({
        where: { id: itemId },
        data: { movedReason: reason.trim() },
      });
      return { moved: updatedTarget, deduplicated: true };
    }
    const movedItem = await tx.dailyPlanItem.create({
      data: {
        planId: nextPlan.id,
        taskId: src.taskId,
        title: src.title,
        plannedMinutes: src.plannedMinutes,
        order: 999,
        source: src.source,
        movedReason: reason.trim(),
      },
    });
    await tx.dailyPlanItem.update({
      where: { id: itemId },
      data: { movedReason: reason.trim() },
    });
    return { moved: movedItem, deduplicated: false };
  });
  // Audit AFTER the transaction commits.
  await writeAudit({
    userId,
    action: "planner.item_moved",
    entity: "DailyPlanItem",
    entityId: itemId,
    meta: { to: nextDay, reason: reason.trim(), deduplicated: created.deduplicated },
  });
  return enrichItem(created.moved);
}

export async function setRestDay(userId: string, isRestDay: boolean, date?: string) {
  const { tz, capacity } = await getUserTz(userId);
  const target = date ?? dayStringInTz(new Date(), tz);
  const plan = await ensurePlan(userId, tz, capacity, target);
  // Hardening wave 0.27.0: turning a day INTO a rest day deletes its pending
  // items and flips the flag in ONE transaction. The first cut ran two
  // separate statements — a crash between them left the items deleted while
  // isRestDay stayed false: an item-less, non-rest day that no UI path
  // explains. Atomic either way; the read-back stays outside the write tx.
  if (isRestDay) {
    await db.$transaction(async (tx) => {
      await tx.dailyPlanItem.deleteMany({ where: { planId: plan.id, done: false } });
      await tx.dailyPlan.update({ where: { id: plan.id }, data: { isRestDay: true } });
    });
  } else {
    await db.dailyPlan.update({ where: { id: plan.id }, data: { isRestDay: false } });
  }
  const updated = await db.dailyPlan.findUniqueOrThrow({
    where: { id: plan.id },
    include: { items: { orderBy: { order: "asc" } } },
  });
  return enrichPlan(updated);
}

export async function setReflection(userId: string, reflection: string, date?: string) {
  const { tz, capacity } = await getUserTz(userId);
  const target = date ?? dayStringInTz(new Date(), tz);
  const plan = await ensurePlan(userId, tz, capacity, target);
  return db.dailyPlan.update({
    where: { id: plan.id },
    data: { reflection },
    include: { items: { orderBy: { order: "asc" } } },
  }).then(enrichPlan);
}

export { startOfDayInTz };
