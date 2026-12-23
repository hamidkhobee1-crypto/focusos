/**
 * AI Agent engine (wave #69 — «ایجنت هوشمند»; hardening wave rewrite).
 *
 * The agent is a poll-driven operator: one "tick" = one heartbeat that
 * (1) assesses the user's real work state, (2) ranks the next best actions
 * with honest reasons (it reuses the deterministic daily-suggest scorer —
 * never invents work), and (3) depending on the permission level, performs a
 * bounded allowlist of actions.
 *
 * Permission ladder (hardening wave — five strictly increasing levels):
 *   OBSERVER   — assessment + recommendations only. Zero business writes.
 *   ADVISOR    — + deadline-warning notifications.
 *   COPILOT    — + REAL proposals: PLAN_ENSURED becomes a PENDING AgentAction
 *                the user explicitly approves or rejects (audited,
 *                server-side truth — the old client-side confirmation claim).
 *   OPERATOR   — + auto-execution of the allowlisted actions within caps
 *                (the legacy PILOT semantics; legacy rows migrated 1:1).
 *   SUPERVISOR — OPERATOR + drains its own PENDING proposal backlog
 *                automatically when the same guardrails pass.
 *
 * Hardening wave concurrency contract:
 *   - The daily action budget is a RESERVE-THEN-ACT atomic increment — the
 *     old read-modify-write lost updates under concurrent ticks and let the
 *     cap be exceeded.
 *   - Once-per-day effects (deadline warning, plan proposal) take a durable
 *     CLAIM (RateLimitWindow row + P2002-as-loss) — exactly one tick wins.
 *   - Item inserts ride the DailyPlanItem (planId, taskId) unique index — a
 *     losing duplicate is absorbed as "already planned", never doubled.
 *   - A per-tick wall-clock budget bounds the heartbeat: when the budget is
 *     spent the tick stops BEFORE the next action, never mid-write.
 *
 * Kill switch (کلید قطع اضطراری): a persistent DB fuse. Once blown
 * (agentKilledAt set) EVERY agent entry point refuses until the user
 * explicitly re-arms. The reason of the halt is recorded (three laws:
 * any pause carries a reason).
 *
 * Honest scope: the agent guides work INSIDE FocusOS (plan, tasks, focus).
 * A web app cannot control the phone's operating system — the UI says so
 * plainly; no capability is ever faked.
 */

import { db } from "@/lib/db";
import { writeAudit } from "@/lib/audit";
import { notifyUser } from "@/lib/notifications";
import { suggestDailyTasks, type Suggestion, type SuggestionTask } from "@/modules/execution/daily-suggest";
import { startOfDayInTz, dayStringInTz } from "@/lib/time";
import {
  parseAgentMode,
  parseAgentPrefs,
  hourInTz,
  isQuietHour,
  resolveActionsCount,
  type AgentMode,
  type AgentPrefs,
} from "@/lib/agent-prefs";
import { ensurePlanItems, createPlanProposal, executeAgentAction, isPrismaUniqueViolation } from "@/modules/agent/actions";

export interface AgentBriefing {
  today: string; // YYYY-MM-DD in the user tz
  capacityMinutes: number;
  plannedMinutes: number;
  planItems: number;
  planDone: number;
  openTasks: number;
  overdueTasks: number;
  focusMinutesToday: number;
  activeMainProjects: number;
  restDay: boolean;
  nextDue: { title: string; dueDate: string; overdue: boolean } | null;
}

export type AgentAutoActionType = "PLAN_ENSURED" | "DEADLINE_WARNING";

export interface AgentAutoAction {
  type: AgentAutoActionType;
  detail: string; // honest Persian explanation of what actually happened
  reason: string;
}

export interface AgentTickResult {
  mode: AgentMode; // the mode the tick ran under (OFF after a kill)
  killed: boolean;
  killReason: string;
  killPreviousMode: string;
  skipped: { quietHours: boolean; capReached: boolean; noTasks: boolean; timeout: boolean };
  briefing: AgentBriefing;
  recommendations: Suggestion[];
  autoActions: AgentAutoAction[];
  actionsUsedToday: number;
  actionsCapToday: number;
  prefs: AgentPrefs;
}

const OPEN_STATUSES = new Set(["TODO", "IN_PROGRESS", "REVIEW"]);

/**
 * Per-tick wall-clock budget (hardening wave): a heartbeat must NEVER run
 * unbounded — the previous engine chained its reads and writes with no
 * overall deadline, so a degraded Turso window could stretch one tick across
 * the whole cron slot. When the budget is spent the engine skips the NEXT
 * actions (skipped.timeout reports it); it never abandons a half-done write
 * because every action below is checked BEFORE it starts.
 */
export const AGENT_TICK_BUDGET_MS = 8_000;

/**
 * Wave #83 — the caller may pass the settings row it ALREADY upserted
 * (the /api/agent/tick route did, one roundtrip before). Without it the
 * engine upserts as before — identical behavior for every other caller.
 * This removes a duplicated sequential settings roundtrip from the hot
 * 60-second heartbeat (recorded telemetry: the tick+notifications
 * exceededCpu cluster) with byte-identical semantics.
 */
export interface AgentTickSettings {
  timezone: string;
  dailyCapacityMinutes: number;
  agentMode: string;
  agentPrefs: string;
  agentKilledAt: Date | null;
  agentKillReason: string;
  agentPreviousMode: string;
  agentActionsDate: string;
  agentActionsCount: number;
}

/**
 * Atomic daily-budget reserve (hardening wave). ONE conditional increment =
 * one owned action slot, judged at the DATABASE:
 *   1. bump agentActionsCount while the row still points at today AND the
 *      cap has room — concurrent ticks each own a distinct slot, none lost;
 *   2. zero rows bumped → either the cap is full for today (done) or the
 *      stored day is stale (first action of a new tz-day): claim the fresh
 *      day conditionally and retry the bump loop, bounded.
 */
async function reserveAgentAction(userId: string, today: string, cap: number): Promise<boolean> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const bumped = await db.userSettings.updateMany({
      where: { userId, agentActionsDate: today, agentActionsCount: { lt: cap } },
      data: { agentActionsCount: { increment: 1 } },
    });
    if (bumped.count === 1) return true;
    const row = await db.userSettings.findUniqueOrThrow({
      where: { userId },
      select: { agentActionsDate: true, agentActionsCount: true },
    });
    if (row.agentActionsDate === today) return false; // cap genuinely reached
    // Stale date — start the new day's counter from zero, conditionally.
    // Losing this race is fine: the winner reset it, and this loop's next
    // bump lands on the fresh row with both reservations counted exactly.
    await db.userSettings.updateMany({
      where: { userId, agentActionsDate: { not: today } },
      data: { agentActionsDate: today, agentActionsCount: 0 },
    });
  }
  return false;
}

/**
 * Exactly-once-per-day durable claim (hardening wave). Reuses the durable
 * counter table as the claim row — zero new tables: the first tick deletes
 * any stale (older-day) row and inserts the claim; a racing insert loses via
 * P2002, which IS the honest "already claimed today" signal. Non-P2002
 * failures propagate (a broken DB must never masquerade as "claimed").
 */
async function claimDaily(userId: string, purpose: string, dayAnchorSeconds: number): Promise<boolean> {
  const key = `agent:claim:${purpose}:${userId}`;
  await db.rateLimitWindow.deleteMany({ where: { key, windowStart: { not: dayAnchorSeconds } } });
  try {
    await db.rateLimitWindow.create({ data: { key, windowStart: dayAnchorSeconds, count: 1 } });
    return true;
  } catch (error) {
    if (isPrismaUniqueViolation(error)) return false;
    throw error;
  }
}

/**
 * One agent heartbeat. Safe by construction: every write path is bounded,
 * logged to AuditLog, capped per day, and suppressed by quiet hours / kill
 * switch / rest day. Never throws for expected business states.
 */
export async function agentTick(
  userId: string,
  opts: { tz: string; todayIso?: string; now?: Date; ip?: string; settings?: AgentTickSettings }
): Promise<AgentTickResult> {
  const now = opts.now ?? new Date();
  const today = opts.todayIso ?? dayStringInTz(now, opts.tz);

  const settings = opts.settings ?? (await db.userSettings.upsert({
    where: { userId },
    create: { userId },
    update: {},
  }));

  const mode = parseAgentMode(settings.agentMode);
  const prefs = parseAgentPrefs(settings.agentPrefs);
  const killed = settings.agentKilledAt !== null && settings.agentKilledAt !== undefined;
  const killReason = settings.agentKillReason ?? "";
  const killPreviousMode = settings.agentPreviousMode ?? "";
  const actionsUsedToday = resolveActionsCount(settings.agentActionsDate, settings.agentActionsCount, today);

  // ── Ground truth: the user's REAL state (never invented) ──
  const dayStart = startOfDayInTz(opts.tz, today);
  const dayEnd = new Date(dayStart.getTime() + 86_400_000);
  const dayAnchorSeconds = Math.floor(dayStart.getTime() / 1000);
  // The budget measures REAL wall-clock from this instant — never the
  // caller-supplied `now` (a test/cron passing a fixed instant must not zero
  // out the budget; the heartbeat's time cost is the one it actually spends).
  const tickDeadline = Date.now() + AGENT_TICK_BUDGET_MS;
  const budgetSpent = () => Date.now() >= tickDeadline;

  const [openTaskRows, plan, focusAgg, mainProjects] = await Promise.all([
    db.task.findMany({
      where: { userId, status: { in: [...OPEN_STATUSES] } },
      include: { milestone: true },
      orderBy: { createdAt: "asc" },
      take: 200,
    }),
    db.dailyPlan.findUnique({
      where: { userId_date: { userId, date: today } },
      include: { items: { orderBy: { order: "asc" } } },
    }),
    db.timeEntry.aggregate({
      _sum: { minutes: true },
      where: { userId, source: "FOCUS", startedAt: { gte: dayStart, lt: dayEnd } },
    }),
    db.project.count({ where: { userId, role: "MAIN", status: "ACTIVE" } }),
  ]);

  // Dependents for scoring (mirrors the planner query shape).
  const openIds = new Set(openTaskRows.map((t) => t.id));
  const dependencies = openIds.size
    ? await db.taskDependency.findMany({ where: { dependsOnTaskId: { in: [...openIds] } } })
    : [];
  const dependentsCount = new Map<string, number>();
  for (const d of dependencies) {
    if (openIds.has(d.taskId)) {
      dependentsCount.set(d.dependsOnTaskId, (dependentsCount.get(d.dependsOnTaskId) ?? 0) + 1);
    }
  }

  const scoringTasks: SuggestionTask[] = openTaskRows.map((t) => ({
    id: t.id,
    title: t.title,
    priority: t.priority as SuggestionTask["priority"],
    status: t.status,
    estimatedMinutes: t.estimatedMinutes ?? 15,
    dueDate: t.dueDate ? t.dueDate.toISOString() : null,
    milestoneDueDate: t.milestone?.dueDate ? t.milestone.dueDate.toISOString() : null,
    dependentsCount: dependentsCount.get(t.id) ?? 0,
  }));

  const suggest = suggestDailyTasks({
    tasks: scoringTasks,
    capacityMinutes: settings.dailyCapacityMinutes,
    todayIso: today,
    maxItems: 3,
  });

  const dueRows = openTaskRows
    .filter((t) => t.dueDate instanceof Date)
    .sort((a, b) => a.dueDate!.getTime() - b.dueDate!.getTime());
  const nextDueRow = dueRows[0];
  const nextDue = nextDueRow?.dueDate
    ? {
        title: nextDueRow.title,
        dueDate: nextDueRow.dueDate.toISOString(),
        overdue: nextDueRow.dueDate.getTime() < now.getTime(),
      }
    : null;

  const briefing: AgentBriefing = {
    today,
    capacityMinutes: settings.dailyCapacityMinutes,
    plannedMinutes: plan?.items.filter((i) => !i.done).reduce((s, i) => s + (i.plannedMinutes ?? 0), 0) ?? 0,
    planItems: plan?.items.length ?? 0,
    planDone: plan?.items.filter((i) => i.done).length ?? 0,
    openTasks: openTaskRows.length,
    overdueTasks: openTaskRows.filter((t) => t.dueDate instanceof Date && t.dueDate.getTime() < now.getTime()).length,
    focusMinutesToday: focusAgg._sum.minutes ?? 0,
    activeMainProjects: mainProjects,
    restDay: plan?.isRestDay ?? false,
    nextDue,
  };

  const idleResult = (effectiveMode: AgentMode): AgentTickResult => ({
    mode: effectiveMode,
    killed,
    killReason,
    killPreviousMode,
    skipped: { quietHours: false, capReached: false, noTasks: false, timeout: false },
    briefing,
    recommendations: [],
    autoActions: [],
    actionsUsedToday,
    actionsCapToday: prefs.maxActionsPerDay,
    prefs,
  });

  // ── Kill switch: the fuse is blown → NOTHING runs, honest state returned. ──
  if (killed) {
    return idleResult("OFF");
  }

  // ── OFF: recommendations stay silent; the user chose no agent. ──
  if (mode === "OFF") {
    return idleResult(mode);
  }

  const quietNow = isQuietHour(prefs, hourInTz(now, opts.tz));
  const capReached = actionsUsedToday >= prefs.maxActionsPerDay;

  const base: AgentTickResult = {
    mode,
    killed: false,
    killReason,
    killPreviousMode,
    skipped: { quietHours: quietNow, capReached, noTasks: suggest.suggestions.length === 0, timeout: false },
    briefing,
    recommendations: suggest.suggestions,
    autoActions: [],
    actionsUsedToday,
    actionsCapToday: prefs.maxActionsPerDay,
    prefs,
  };

  // Quiet hours: the agent makes no pushes and no actions (assessment stays
  // available on the page — the read path above already ran).
  if (quietNow) {
    return base;
  }

  // Permission ladder — strictly increasing capability (see header).
  const canNotify = mode !== "OBSERVER"; // ADVISOR and above
  const canPropose = mode === "COPILOT" || mode === "OPERATOR" || mode === "SUPERVISOR";
  const canAutoExecute = mode === "OPERATOR" || mode === "SUPERVISOR";

  const autoActions: AgentAutoAction[] = [];
  let ownedSlots = 0; // reservations this tick actually took from the daily budget
  let planFilledThisTick = false; // the drain already created today's plan items

  // ── SUPERVISOR drains its own PENDING proposal backlog (the level's
  // defining capability): same allowlist, same caps, same budget — the
  // proposals just no longer wait for a manual approval. ──
  if (mode === "SUPERVISOR") {
    const pending = await db.agentAction.findMany({
      where: { userId, status: "PENDING", type: "PLAN_ENSURED" },
      orderBy: { createdAt: "asc" },
      take: 5,
    });
    for (const action of pending) {
      if (budgetSpent()) break;
      if (!(await reserveAgentAction(userId, today, prefs.maxActionsPerDay))) break;
      ownedSlots += 1;
      const outcome = await executeAgentAction(userId, action.id, {
        today,
        capacityMinutes: settings.dailyCapacityMinutes,
        via: "supervisor-drain",
        ip: opts.ip,
      });
      planFilledThisTick = planFilledThisTick || outcome.created > 0;
      autoActions.push({
        type: "PLAN_ENSURED",
        detail: outcome.created > 0
          ? `${outcome.created} اقدامِ تأییدنشده در برنامهٔ امروز ثبت شد`
          : "اقدام قبلاً در برنامه ثبت شده بود",
        reason: "ناظر: پیشنهادِ در انتظار پاسخ شما به‌طور خودکار اجرا شد",
      });
    }
  }

  // ── Auto-action 1: today's plan. OPERATOR/SUPERVISOR execute it directly
  // (idempotent — the unique index absorbs a concurrent duplicate);
  // COPILOT proposes it as a PENDING AgentAction for explicit approval.
  // The briefing's planItems was read at tick START — the drain above may
  // have filled the plan after that read, so the runtime flag guards the
  // double execution. ──
  if (!planFilledThisTick && !briefing.restDay && briefing.planItems === 0 && suggest.suggestions.length > 0 && !budgetSpent()) {
    if (canAutoExecute) {
      if (await reserveAgentAction(userId, today, prefs.maxActionsPerDay)) {
        ownedSlots += 1;
        const { created } = await ensurePlanItems(userId, {
          today,
          capacityMinutes: settings.dailyCapacityMinutes,
          suggestions: suggest.suggestions,
        });
        autoActions.push({
          type: "PLAN_ENSURED",
          detail: created > 0
            ? `${created} اقدام برای امروز در برنامه ثبت شد`
            : "برنامهٔ امروز از قبل موجود بود؛ چیزی تکرار نشد",
          reason: "اپراتور: برنامهٔ روز خالی بود و وظیفهٔ واقعی برای شروع وجود دارد",
        });
        await writeAudit({
          userId,
          action: "agent.plan_ensured",
          entity: "DailyPlan",
          entityId: today,
          meta: { date: today, items: created, mode },
          ip: opts.ip,
        });
      }
    } else if (canPropose) {
      if (await reserveAgentAction(userId, today, prefs.maxActionsPerDay)) {
        ownedSlots += 1;
        if (await claimDaily(userId, "plan-propose", dayAnchorSeconds)) {
          await createPlanProposal(userId, { today, suggestions: suggest.suggestions });
          autoActions.push({
            type: "PLAN_ENSURED",
            detail: `${suggest.suggestions.length} اقدام برای تأیید شما پیشنهاد شد`,
            reason: "هم‌خلبان: برنامهٔ روز خالی بود؛ ثبت فقط با تأیید شما انجام می‌شود",
          });
          await writeAudit({
            userId,
            action: "agent.plan_proposed",
            entity: "AgentAction",
            entityId: today,
            meta: { date: today, items: suggest.suggestions.length, mode },
            ip: opts.ip,
          });
        }
      }
    }
  }

  // ── Auto-action 2: deadline warnings — ONE per day per user, ADVISOR and
  // above. Wave #71: the scheduled heartbeat runs the tick up to 12×/day, so
  // a repeated "overdue" push for the same task set would become noise. The
  // durable claim (not a find-then-create) makes the once-per-day promise
  // hold even when two ticks race on the same user. ──
  if (canNotify && !briefing.restDay && briefing.overdueTasks > 0 && !budgetSpent()) {
    if (await reserveAgentAction(userId, today, prefs.maxActionsPerDay)) {
      ownedSlots += 1;
      if (await claimDaily(userId, "deadline", dayAnchorSeconds)) {
        const deadlineDedupeId = `agent-deadline-${today}`;
        await notifyUser(userId, {
          type: "SYSTEM",
          title: "هشدار موعد ایجنت",
          body: `${briefing.overdueTasks} وظیفهٔ باز موعدش گذشته است. اولویت اول: «${suggest.suggestions[0]?.title ?? briefing.nextDue?.title ?? ""}»`,
          linkUrl: "/tasks",
          relatedId: deadlineDedupeId,
        });
        autoActions.push({
          type: "DEADLINE_WARNING",
          detail: `هشدار برای ${briefing.overdueTasks} وظیفهٔ عقب‌افتاده ارسال شد`,
          reason: "موعد گذشته بدون اقدام، ریسک اجرا را بالا می‌برد",
        });
        await writeAudit({
          userId,
          action: "agent.deadline_warning",
          entity: "Task",
          meta: { date: today, overdue: briefing.overdueTasks, mode },
          ip: opts.ip,
        });
      }
    }
  }

  if (ownedSlots > 0) {
    // Re-read the authoritative counter (concurrent ticks bump it too — the
    // response must reflect the REAL day count, not this tick's private sum).
    const fresh = await db.userSettings.findUniqueOrThrow({
      where: { userId },
      select: { agentActionsDate: true, agentActionsCount: true },
    });
    base.actionsUsedToday = fresh.agentActionsDate === today ? fresh.agentActionsCount : ownedSlots;
    base.skipped.timeout = budgetSpent();
    base.autoActions = autoActions;
    await db.userSettings.update({ where: { userId }, data: { agentLastTickAt: now } });
    return base;
  }

  await db.userSettings.update({ where: { userId }, data: { agentLastTickAt: now } });
  return base;
}
