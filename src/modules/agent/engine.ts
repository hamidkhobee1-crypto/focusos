/**
 * AI Agent engine (wave #69 — «ایجنت هوشمند» + «کلید قطع اضطراری»).
 *
 * The agent is a poll-driven operator: one "tick" = one heartbeat that
 * (1) assesses the user's real work state, (2) ranks the next best actions
 * with honest reasons (it reuses the deterministic daily-suggest scorer —
 * never invents work), and (3) depending on the mode, performs a bounded
 * allowlist of AUTO actions.
 *
 * Mode contract — five permission tiers (wave 0.26.2, audit Part B):
 *   OFF        — nothing happens, ever.
 *   OBSERVER   — the strictest active tier: the heartbeat runs and the
 *                agent reports what it sees (the briefing), but stays
 *                silent otherwise — zero recommendations, zero writes,
 *                zero notifications, no lease, no telemetry write.
 *   ADVISOR    — assessment + recommendations only (read-only).
 *   COPILOT    — ADVISOR + real approval flow (reconciliation wave
 *                0.27.1-E): the day's suggestions persist as ONE PENDING
 *                AgentAction row; the user approves/rejects through CAS
 *                endpoints and an approve lands the items in today's plan
 *                exactly once. Bounded, once-per-day (unique dedupeKey),
 *                capped, fuse-checked, audited, notified.
 *   OPERATOR   — COPILOT + bounded AUTO actions (ensure the day's plan,
 *                deadline warnings), each logged, capped by prefs. The old
 *                PILOT tier under its canonical name — stored legacy rows
 *                read through the alias, behavior byte-identical.
 *   SUPERVISOR — OPERATOR + ONE consolidated supervision report per day
 *                (plan progress, overdue work, open risks, strategies
 *                awaiting the user's decision), built ONLY from real rows,
 *                deduped per day and counted against the same daily cap.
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

import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { writeAudit } from "@/lib/audit";
import { notifyUser } from "@/lib/notifications";
import { suggestDailyTasks, type Suggestion, type SuggestionTask } from "@/modules/execution/daily-suggest";
import { adaptiveSummary } from "@/modules/execution/attempts";
import { startOfDayInTz, dayStringInTz } from "@/lib/time";
import {
  parseAgentMode,
  parseAgentPrefs,
  hourInTz,
  isQuietHour,
  resolveActionsCount,
  canAutoAction,
  canQuickAction,
  canSupervise,
  type AgentMode,
  type AgentPrefs,
} from "@/lib/agent-prefs";

/**
 * COPILOT pending approval bound (reconciliation wave 0.27.1-E): the
 * persisted payload carries at most the top-3 suggestions the engine
 * already ranks — an approval is a bounded, reviewable unit, never a
 * dump of the whole candidate list.
 */
const COPILOT_PENDING_MAX_ITEMS = 3;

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

export type AgentAutoActionType =
  | "PLAN_ENSURED"
  | "DEADLINE_WARNING"
  | "SUPERVISION_REPORT"
  | "COPILOT_PENDING";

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
  skipped: { quietHours: boolean; capReached: boolean; noTasks: boolean; leaseBusy: boolean };
  briefing: AgentBriefing;
  recommendations: Suggestion[];
  autoActions: AgentAutoAction[];
  actionsUsedToday: number;
  actionsCapToday: number;
  prefs: AgentPrefs;
}

const OPEN_STATUSES = new Set(["TODO", "IN_PROGRESS", "REVIEW"]);

/**
 * Security-audit fix — per-user tick lease TTL. One heartbeat per user at a
 * time: the page poll and the scheduled sweep (or two tabs) both hit the
 * same engine, and the old code serialized NOTHING, so concurrent ticks
 * duplicated PLAN_ENSURED items and raced the deadline-warning dedupe.
 * The lease lives in UserSettings.agentTickLeaseAt (one atomic conditional
 * UPDATE decides the winner). A tick that crashed mid-way leaves the lease
 * behind; after this TTL any other tick may take over. 120s comfortably
 * covers a bounded tick (every DB op has its own 5s deadline) while never
 * blocking a user for long after an abandoned run.
 */
export const AGENT_TICK_LEASE_TTL_MS = 120_000;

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

  // ── Kill switch: the fuse is blown → NOTHING runs, honest state returned. ──
  if (killed) {
    return {
      mode: "OFF",
      killed: true,
      killReason,
      killPreviousMode,
      skipped: { quietHours: false, capReached: false, noTasks: false, leaseBusy: false },
      briefing,
      recommendations: [],
      autoActions: [],
      actionsUsedToday,
      actionsCapToday: prefs.maxActionsPerDay,
      prefs,
    };
  }

  // ── OFF: recommendations stay silent; the user chose no agent. ──
  if (mode === "OFF") {
    return {
      mode,
      killed: false,
      killReason,
      killPreviousMode,
      skipped: { quietHours: false, capReached: false, noTasks: false, leaseBusy: false },
      briefing,
      recommendations: [],
      autoActions: [],
      actionsUsedToday,
      actionsCapToday: prefs.maxActionsPerDay,
      prefs,
    };
  }

  // ── OBSERVER (five-tier upgrade): the strictest active tier. The agent
  // LOOKS and reports — the briefing above is the entire product — and
  // nothing else happens: no recommendations, no lease (there is nothing to
  // serialize — the tier performs zero writes), no agentLastTickAt update,
  // no notification, no plan write. Read-only means read-only byte-for-byte.
  if (mode === "OBSERVER") {
    return {
      mode,
      killed: false,
      killReason,
      killPreviousMode,
      skipped: { quietHours: false, capReached: false, noTasks: false, leaseBusy: false },
      briefing,
      recommendations: [],
      autoActions: [],
      actionsUsedToday,
      actionsCapToday: prefs.maxActionsPerDay,
      prefs,
    };
  }

  // ── Per-user tick lease (security-audit fix): exactly ONE heartbeat per ──
  // user at a time. The acquisition is ONE atomic conditional UPDATE — the
  // lease is taken only when it is free or older than the TTL — so under any
  // interleaving (page poll vs scheduled sweep vs two tabs) exactly one tick
  // proceeds. A loser returns an honest leaseBusy result WITHOUT running any
  // action; the winner's work is the same work the loser would have done.
  const leaseCutoff = new Date(now.getTime() - AGENT_TICK_LEASE_TTL_MS);
  const acquired = await db.userSettings.updateMany({
    where: { userId, OR: [{ agentTickLeaseAt: null }, { agentTickLeaseAt: { lt: leaseCutoff } }] },
    data: { agentTickLeaseAt: now },
  });
  if (acquired.count === 0) {
    return {
      mode,
      killed: false,
      killReason,
      killPreviousMode,
      skipped: { quietHours: false, capReached: false, noTasks: false, leaseBusy: true },
      briefing,
      recommendations: [],
      autoActions: [],
      actionsUsedToday,
      actionsCapToday: prefs.maxActionsPerDay,
      prefs,
    };
  }

  try {
    // The lease is ours: the counter and the fuse are re-read FRESH — the
    // passed-in settings snapshot may predate the previous tick's counter
    // write (the old code could clobber it with a stale count), and the
    // fuse may have been blown AFTER this tick started (the kill switch
    // must stop even an in-flight heartbeat from writing).
    const fresh = await db.userSettings.findUnique({
      where: { userId },
      select: { agentKilledAt: true, agentKillReason: true, agentActionsDate: true, agentActionsCount: true },
    });
    if (fresh?.agentKilledAt != null) {
      return {
        mode: "OFF",
        killed: true,
        killReason: fresh.agentKillReason ?? "",
        killPreviousMode,
        skipped: { quietHours: false, capReached: false, noTasks: false, leaseBusy: false },
        briefing,
        recommendations: [],
        autoActions: [],
        actionsUsedToday: resolveActionsCount(fresh.agentActionsDate, fresh.agentActionsCount, today),
        actionsCapToday: prefs.maxActionsPerDay,
        prefs,
      };
    }
    // Truthful counter: the previous tick's write (if any) landed before we
    // took the lease, so this read is authoritative for the cap math below.
    const usedStart = resolveActionsCount(fresh?.agentActionsDate ?? settings.agentActionsDate, fresh?.agentActionsCount ?? settings.agentActionsCount, today);

    const quietNow = isQuietHour(prefs, hourInTz(now, opts.tz));
    const capReached = usedStart >= prefs.maxActionsPerDay;

    const base: AgentTickResult = {
      mode,
      killed: false,
      killReason,
      killPreviousMode,
      skipped: { quietHours: quietNow, capReached, noTasks: suggest.suggestions.length === 0, leaseBusy: false },
      briefing,
      recommendations: suggest.suggestions,
      autoActions: [],
      actionsUsedToday: usedStart,
      actionsCapToday: prefs.maxActionsPerDay,
      prefs,
    };

    // Quiet hours: the agent makes no pushes (assessment still available on the page).
    if (quietNow) {
      return base;
    }

    const autoActions: AgentAutoAction[] = [];
    let used = usedStart;

    // ── COPILOT real approval flow (reconciliation wave 0.27.1-E) ──
    // Until this wave the COPILOT tier's «اقدام با تأیید کاربر» was a client
    // side-only claim: nothing persisted, nothing to confirm on the server.
    // Now the tier's tick persists the day's suggestions as ONE PENDING
    // AgentAction row (payload = the exact suggestions, byte-honest), once
    // per day by the unique dedupeKey (a racing second tick loses with an
    // honest P2002 skip — the same "unique constraint is the authority"
    // contract as plan generation), counts against the same daily cap,
    // re-checks the fresh fuse right before the write, notifies once and
    // audits. OPERATOR/SUPERVISOR deliberately skip this block: their
    // PLAN_ENSURED already writes the plan directly.
    if (canQuickAction(mode) && !canAutoAction(mode) && !capReached && suggest.suggestions.length > 0) {
      const fuse = await freshFuse();
      if (fuse.agentKilledAt != null) {
        return {
          mode: "OFF",
          killed: true,
          killReason: fuse.agentKillReason,
          killPreviousMode,
          skipped: { quietHours: false, capReached: false, noTasks: false, leaseBusy: false },
          briefing,
          recommendations: [],
          autoActions: [],
          actionsUsedToday: used,
          actionsCapToday: prefs.maxActionsPerDay,
          prefs,
        };
      }
      const dedupeKey = `agent-copilot-${userId}-${today}`;
      const payload = suggest.suggestions.slice(0, COPILOT_PENDING_MAX_ITEMS);
      const created = await db.agentAction
        .create({
          data: {
            userId,
            type: "PLAN_SUGGESTION",
            payloadJson: JSON.stringify(payload),
            status: "PENDING",
            detail: `${payload.length} پیشنهاد برای امروز — منتظر تأیید شما`,
            dedupeKey,
          },
        })
        .catch((error: unknown) => {
          // Lost the once-per-day race (a concurrent tick created the row):
          // an honest skip, never a duplicate pending approval.
          if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
            return null;
          }
          throw error;
        });
      if (created) {
        autoActions.push({
          type: "COPILOT_PENDING",
          detail: `${payload.length} پیشنهاد در انتظار تأیید شما ثبت شد`,
          reason: "هم‌خلبان: اقدام فقط با تأیید صریح شما انجام می‌شود",
        });
        used += 1;
        await notifyUser(userId, {
          type: "SYSTEM",
          title: "پیشنهادهای در انتظار تأیید",
          body: `${payload.length} اقدام پیشنهادی برای امروز آماده است — تأیید یا رد کنید.`,
          linkUrl: "/agent",
          relatedId: dedupeKey,
        });
        await writeAudit({
          userId,
          action: "agent.copilot_pending_created",
          entity: "AgentAction",
          entityId: created.id,
          meta: { date: today, items: payload.length, mode, dedupeKey },
          ip: opts.ip,
        });
      }
    }


    // Fuse re-check immediately before ANY write: a kill that lands while
    // this tick is between its reads and its writes is honored — the
    // in-flight heartbeat aborts without performing a single action. The
    // FRESH reason travels with the abort (three laws: any halt carries its
    // real reason, not a stale snapshot).
    async function freshFuse(): Promise<{ agentKilledAt: Date | null; agentKillReason: string }> {
      return (
        (await db.userSettings.findUnique({
          where: { userId },
          select: { agentKilledAt: true, agentKillReason: true },
        })) ?? { agentKilledAt: null, agentKillReason: "" }
      );
    }

    // ── OPERATOR auto-action 1 (canonical name of the old PILOT tier;
    // legacy rows arrive here through the alias): ensure today's plan
    // exists (once per day, capped). ──
    if (canAutoAction(mode) && !capReached && !briefing.restDay && briefing.planItems === 0 && suggest.suggestions.length > 0) {
      const fuse = await freshFuse();
      if (fuse.agentKilledAt != null) {
        return {
          mode: "OFF",
          killed: true,
          killReason: fuse.agentKillReason,
          killPreviousMode,
          skipped: { quietHours: false, capReached: false, noTasks: false, leaseBusy: false },
          briefing,
          recommendations: [],
          autoActions: [],
          actionsUsedToday: used,
          actionsCapToday: prefs.maxActionsPerDay,
          prefs,
        };
      }
      // Atomicity fix (security audit): the plan row and its items are ONE
      // unit — the old shape (upsert, then independent parallel creates)
      // could leave a plan with NO items if the process died between the two
      // steps, and a crash mid-creates left a partial set. One interactive
      // transaction: all-or-nothing, every operation still bounded by its
      // own 5s DB deadline. The creates are sequential by necessity (a
      // Prisma interactive tx client must be used sequentially) — bounded
      // at maxItems suggestions, so the roundtrip cost stays tiny; the
      // wave-#83 parallelism note is superseded by the atomicity contract.
      const planRowId = await db.$transaction(async (tx) => {
        const planRow = await tx.dailyPlan.upsert({
          where: { userId_date: { userId, date: today } },
          create: { userId, date: today, capacityMinutes: settings.dailyCapacityMinutes },
          update: {},
        });
        for (let idx = 0; idx < suggest.suggestions.length; idx++) {
          const s = suggest.suggestions[idx]!;
          try {
            await tx.dailyPlanItem.create({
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
            });
          } catch (error) {
            // Reconciliation wave 0.27.1-E: the (planId, taskId) unique index
            // is the idempotency authority. A concurrent USER item for the
            // same task landing between the planItems===0 read and this write
            // is «already planned» — absorbed honestly, never a 500, never a
            // duplicate row.
            if (!(error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002")) {
              throw error;
            }
          }
        }
        return planRow.id;
      });
      autoActions.push({
        type: "PLAN_ENSURED",
        detail: `${suggest.suggestions.length} اقدام برای امروز در برنامه ثبت شد`,
        reason: "اپراتور: برنامهٔ روز خالی بود و وظیفهٔ واقعی برای شروع وجود دارد",
      });
      used += 1;
      await writeAudit({
        userId,
        action: "agent.plan_ensured",
        entity: "DailyPlan",
        entityId: planRowId,
        meta: { date: today, items: suggest.suggestions.length, mode },
        ip: opts.ip,
      });
    }

    // ── OPERATOR auto-action 2: deadline warnings — ONE per day per user. ──
    // Wave #71: the scheduled heartbeat runs the tick up to 12×/day, so a
    // repeated "overdue" push for the same task set would become noise. The
    // dedupe key already carries the date (agent-deadline-<today>); the engine
    // now checks it before writing, making the warning genuinely once-per-day
    // instead of "until the cap absorbs it" (honest: LESS push, never more).
    if (canAutoAction(mode) && !briefing.restDay && briefing.overdueTasks > 0 && used < prefs.maxActionsPerDay) {
      const fuse = await freshFuse();
      if (fuse.agentKilledAt != null) {
        return {
          mode: "OFF",
          killed: true,
          killReason: fuse.agentKillReason,
          killPreviousMode,
          skipped: { quietHours: false, capReached: false, noTasks: false, leaseBusy: false },
          briefing,
          recommendations: [],
          autoActions: [],
          actionsUsedToday: used,
          actionsCapToday: prefs.maxActionsPerDay,
          prefs,
        };
      }
      const deadlineDedupeId = `agent-deadline-${today}`;
      const alreadyNotified = await db.notification.findFirst({
        where: { userId, type: "SYSTEM", relatedId: deadlineDedupeId },
        select: { id: true },
      });
      if (!alreadyNotified) {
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
          reason: "اپراتور: موعد گذشته بدون اقدام، ریسک اجرا را بالا می‌برد",
        });
        used += 1;
        await writeAudit({
          userId,
          action: "agent.deadline_warning",
          entity: "Task",
          meta: { date: today, overdue: briefing.overdueTasks, mode },
          ip: opts.ip,
        });
      }
    }

    // ── SUPERVISOR delta: ONE consolidated supervision report per day. ──
    // Everything it says comes from real rows (no invented content): the
    // plan's progress against capacity, the overdue count, the open risks
    // and the strategies that escalated to a human decision. Same
    // guardrails as every auto action: the daily cap, the fresh fuse
    // re-check, the per-day dedupe and the audit row.
    if (canSupervise(mode) && !capReached && !briefing.restDay && used < prefs.maxActionsPerDay) {
      const fuse = await freshFuse();
      if (fuse.agentKilledAt != null) {
        return {
          mode: "OFF",
          killed: true,
          killReason: fuse.agentKillReason,
          killPreviousMode,
          skipped: { quietHours: false, capReached: false, noTasks: false, leaseBusy: false },
          briefing,
          recommendations: [],
          autoActions: [],
          actionsUsedToday: used,
          actionsCapToday: prefs.maxActionsPerDay,
          prefs,
        };
      }
      const supervisionDedupeId = `agent-supervision-${today}`;
      const alreadySupervised = await db.notification.findFirst({
        where: { userId, type: "SYSTEM", relatedId: supervisionDedupeId },
        select: { id: true },
      });
      if (!alreadySupervised) {
        // Real sources only: the adaptive summary's escalated tasks are the
        // SAME rows the /adaptive page shows as «نیازمند تصمیم شما»; open
        // risks follow the product's OPEN|MONITORING convention.
        const [adaptive, openRisks] = await Promise.all([
          adaptiveSummary(userId),
          db.risk.count({ where: { userId, status: { in: ["OPEN", "MONITORING"] } } }),
        ]);
        const escalated = adaptive.escalatedTasks.length;
        const body = [
          `برنامهٔ امروز: ${briefing.planDone} از ${briefing.planItems} اقدام انجام شد`,
          `${briefing.overdueTasks} وظیفهٔ عقب‌افتاده`,
          `${openRisks} ریسک باز`,
          escalated > 0 ? `${escalated} راهبرد نیازمند تصمیم شما` : null,
        ]
          .filter(Boolean)
          .join(" · ");
        await notifyUser(userId, {
          type: "SYSTEM",
          title: "گزارش ناظر ایجنت",
          body,
          linkUrl: escalated > 0 ? "/adaptive" : "/tasks",
          relatedId: supervisionDedupeId,
        });
        autoActions.push({
          type: "SUPERVISION_REPORT",
          detail: "گزارش یک‌باردرروز ناظر ارسال شد",
          reason: "ناظر: تصویر کامل وضعیت، فقط از دادهٔ واقعی دفترچه",
        });
        used += 1;
        await writeAudit({
          userId,
          action: "agent.supervision_report",
          entity: "Notification",
          meta: { date: today, overdue: briefing.overdueTasks, openRisks, escalatedTasks: escalated, mode },
          ip: opts.ip,
        });
      }
    }

    if (autoActions.length > 0) {
      await db.userSettings.update({
        where: { userId },
        data: { agentActionsDate: today, agentActionsCount: used, agentLastTickAt: now },
      });
    } else {
      await db.userSettings.update({ where: { userId }, data: { agentLastTickAt: now } });
    }

    return { ...base, autoActions, actionsUsedToday: used };
  } finally {
    // Release the lease ONLY if it is still ours (a kill/rearm, or another
    // tick that legitimately took over after a TTL expiry, must never be
    // cleared by this finally).
    await db.userSettings
      .updateMany({ where: { userId, agentTickLeaseAt: now }, data: { agentTickLeaseAt: null } })
      .catch(() => undefined);
  }
}
