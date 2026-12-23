/**
 * Daily planner service: ensures a DailyPlan row per (user, day in user tz),
 * generates the top-3 suggestions from REAL open tasks, replaces pending
 * system items on regeneration, supports manual items, rest days, reflections,
 * and moving an unfinished item to tomorrow with a mandatory reason.
 */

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
import { isPrismaUniqueViolation } from "@/modules/agent/actions";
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

/**
 * Race-safe plan creation (hardening wave): upsert on the (userId, date)
 * unique constraint instead of find-then-create — two concurrent first
 * requests used to both miss, then one crashed with an unmapped P2002 → 500.
 * The unique index makes the second concurrent creator the honest winner of
 * an existing plan; no error, no duplicate plan row.
 */
async function ensurePlan(userId: string, tz: string, capacity: number, day: string) {
  return db.dailyPlan.upsert({
    where: { userId_date: { userId, date: day } },
    create: { userId, date: day, capacityMinutes: capacity },
    update: {},
    include: { items: { orderBy: { order: "asc" } } },
  });
}

async function openTaskSuggestions(userId: string, tz: string, capacity: number) {
  const today = dayStringInTz(new Date(), tz);
  const tasks = await db.task.findMany({
    where: { userId, status: { in: ["TODO", "IN_PROGRESS", "REVIEW"] } },
    include: { milestone: { select: { dueDate: true } } },
  });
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
  return { result: suggestDailyTasks({ tasks: input, capacityMinutes: capacity, todayIso: today }), day: today };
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
  // Hardening wave — the replace-and-refill is ONE transaction: the old
  // shape deleted pending SYSTEM items and then created the new ones in a
  // bare loop, so a mid-loop DB timeout (the documented 1–3s degraded RTT)
  // left a HALF-GENERATED plan — old items gone, new items partial — with
  // no audit row. The transaction makes the step atomic; the audit only
  // records a committed truth. The generous-but-bounded timeout mirrors the
  // wipe path's budget (4 statements × degraded RTT).
  await db.$transaction(
    async (tx) => {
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
          // Hardening wave: with replacePending=false the plan may already
          // hold a pending row for the same task — the (planId, taskId)
          // unique index now turns that duplicate into P2002. The honest
          // answer is "already planned", not a 500: absorb the guard's
          // signal and keep filling the rest of the day.
          if (!isPrismaUniqueViolation(error)) throw error;
        }
      }
    },
    { timeout: 30_000, maxWait: 10_000 }
  );
  await writeAudit({
    userId,
    action: "planner.generated",
    entity: "DailyPlan",
    entityId: plan.id,
    meta: { date: target, suggestions: result.suggestions.length, replacePending: opts.replacePending },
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
  const count = await db.dailyPlanItem.count({ where: { planId: plan.id } });
  const item = await db.dailyPlanItem.create({
    data: {
      planId: plan.id,
      title: input.title,
      plannedMinutes: input.plannedMinutes,
      taskId: input.taskId ?? null,
      order: count + 1,
      source: "USER",
    },
  });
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
  // Hardening wave — repeated moves used to stack DUPLICATE rows in the
  // target day (no dedup, no unique guard for this path). Now the existing
  // pending row for the same task in the target plan is UPDATED with the
  // newest reason instead of creating a second copy; a taskless (manual)
  // item has no task anchor, so the dedup matches on the source row's id
  // lineage via (planId, source, title, plannedMinutes) for that case.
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
      // The dedup path: the target already holds the pending row — update it
      // (newest reason wins) instead of stacking a second copy, and return
      // the UPDATED row (updateMany-style reads of the stale object would
      // answer yesterday's reason).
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
  if (isRestDay) {
    await db.dailyPlanItem.deleteMany({ where: { planId: plan.id, done: false } });
  }
  const updated = await db.dailyPlan.update({
    where: { id: plan.id },
    data: { isRestDay },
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
