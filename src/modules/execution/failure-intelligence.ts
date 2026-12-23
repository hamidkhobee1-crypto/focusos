/**
 * Failure Intelligence — the cross-source failure layer the audit demanded
 * (the master prompt's «failure intelligence» item, the one name that had no
 * home in the tree until this wave).
 *
 * What existed before: the StrategyAttempt ledger already analyses FAILED
 * strategy attempts (eleven categories, confidence, temporality) and the
 * /adaptive dashboard shows their top categories and escalations. What did
 * NOT exist: the daily execution failure surface — plan items that were
 * planned and never done, tasks blocked or overdue for real days, agent
 * suggestions the user keeps rejecting, rest days that quietly become
 * avoidance. Those lived in four separate tables with no aggregation and no
 * feedback.
 *
 * This module reads ONLY real rows, in ONE user's scope (IDOR-safe by
 * construction — every query carries userId), with bounded takes, and
 * returns honest zeros when there is nothing. Every pattern carries its
 * evidence (the real numbers that produced it) and one actionable
 * recommendation. A pattern that cannot be supported by data never fires —
 * an empty account gets the honest HEALTHY info, not manufactured insights.
 *
 * No schema change: the intelligence is computed from the existing ledgers
 * (DailyPlan/DailyPlanItem, Task, AgentAction, StrategyAttempt), so the
 * deploy path needs no migration and the Turso free plan carries no new
 * table. The metrics it reports carry their definition + data source in the
 * DTO itself — the dashboard card renders them, keeping the wave 0.27.0-D
 * contract (no naked numbers).
 */

import { db } from "@/lib/db";
import { dayStringInTz, startOfDayInTz, addDays } from "@/lib/time";
import {
  FAILURE_CATEGORY_LABELS,
  type FailureCategory,
} from "@/lib/adaptive-constants";

export type FailureSeverity = "HIGH" | "MEDIUM" | "LOW" | "INFO";

export interface FailurePattern {
  id: string;
  severity: FailureSeverity;
  title: string;
  evidence: string;
  recommendation: string;
}

export interface SourceStat {
  planned: number;
  done: number;
  missed: number;
}

export interface ChronicMissedTask {
  taskId: string;
  title: string;
  missedDays: number;
  doneCount: number;
}

export interface FailureTrend {
  firstHalfMissRate: number;
  secondHalfMissRate: number;
  direction: "IMPROVING" | "WORSENING" | "STABLE";
}

export interface FailureAggregates {
  windowDays: number;
  from: string;
  today: string;
  plans: {
    daysWithPlan: number;
    restDays: number;
    planned: number;
    done: number;
    missed: number;
    missRate: number;
  };
  bySource: { SYSTEM: SourceStat; USER: SourceStat };
  chronicMissedTasks: ChronicMissedTask[];
  tasks: { total: number; blocked: number; cancelled: number; overdue: number };
  agent: { rejected: number; executed: number; pending: number; pendingStale: number };
  attempts: {
    failed: number;
    topCategories: { category: FailureCategory; label: string; count: number }[];
  };
  trend: FailureTrend;
}

export interface FailureIntelligenceDto extends FailureAggregates {
  patterns: FailurePattern[];
  generatedAt: string;
}

const STALE_PENDING_DAYS = 7;
const MAX_CHRONIC_TASKS = 5;
const ATTEMPTS_TAKE = 200;

/**
 * The planner's capacity haircut — PURE and unit-testable. The declared
 * daily capacity is never rewritten; this scale only decides how much of it
 * the ENGINE tries to fill. Conservative thresholds on purpose: the engine
 * changes its behavior only when the miss ledger is large enough to be a
 * pattern (not noise), and the reason string travels with every suggestion
 * it affects, so the user always sees WHY today's plan is lighter.
 *   missRate < 0.35 (or a thin ledger < 8 items) → 1.0 (classic behavior)
 *   missRate ≥ 0.35 → 0.85
 *   missRate ≥ 0.50 → 0.70
 */
export function capacityScaleFor(missRate: number, plannedItems: number): number {
  if (plannedItems < 8) return 1;
  if (missRate >= 0.5) return 0.7;
  if (missRate >= 0.35) return 0.85;
  return 1;
}

const rate = (part: number, whole: number): number =>
  whole <= 0 ? 0 : Math.round((part / whole) * 100) / 100;

const pct = (r: number): string => `${Math.round(r * 100)}٪`;

const emptySource = (): SourceStat => ({ planned: 0, done: 0, missed: 0 });

/**
 * The pattern engine — PURE, no I/O, so it is unit-testable against synthetic
 * aggregates. Thresholds are conservative on purpose: a pattern that fires
 * on noise teaches the user to ignore patterns.
 */
export function deriveFailurePatterns(a: FailureAggregates): FailurePattern[] {
  const patterns: FailurePattern[] = [];

  // 1 — the day plans are simply not being executed.
  if (a.plans.planned >= 5 && a.plans.missRate >= 0.5) {
    patterns.push({
      id: "MISS_RATE_HIGH",
      severity: "HIGH",
      title: "بیش از نیمی از برنامه‌های روزهای گذشته اجرا نشده‌اند",
      evidence: `${a.plans.missed} آیتم از ${a.plans.planned} آیتمِ برنامه‌ریزی‌شده در ${a.plans.daysWithPlan} روز گذشته انجام نشده (نرخ عدم انجام ${pct(a.plans.missRate)}).`,
      recommendation:
        "ظرفیت واقعی امروز را با برنامه مقایسه کن: یا سقف روزانه را کم کن، یا هر آیتم را به قطعه‌های کوچک‌تر بشکن تا برنامه با واقعیت روز هم‌اندازه شود.",
    });
  }

  // 2 — the ENGINE overcommits: SYSTEM items fail far more than USER items.
  const sys = a.bySource.SYSTEM;
  const usr = a.bySource.USER;
  if (sys.planned >= 10 && rate(sys.missed, sys.planned) >= 0.6 && usr.planned > 0 && rate(usr.missed, usr.planned) < 0.35) {
    patterns.push({
      id: "SYSTEM_OVERCOMMIT",
      severity: "MEDIUM",
      title: "پیشنهادهای خودکار بیش از انتخاب‌های خودت شکست می‌خورند",
      evidence: `آیتم‌های سیستمی: ${sys.missed} از ${sys.planned} انجام نشده (${pct(rate(sys.missed, sys.planned))})؛ آیتم‌های خودت: ${usr.missed} از ${usr.planned} (${pct(rate(usr.missed, usr.planned))}).`,
      recommendation:
        "در تنظیمات برنامه‌ریز ظرفیت یا اولویت‌بندی را بازبینی کن — موتور در حال پیشنهاد دادن حجمی است که روز واقعی تو جا نمی‌شود.",
    });
  }

  // 3 — the chronic avoider: the same task planned again and again, never done.
  const chronic = a.chronicMissedTasks[0];
  if (chronic && chronic.missedDays >= 3 && chronic.doneCount === 0) {
    patterns.push({
      id: "CHRONIC_AVOIDED_TASK",
      severity: "HIGH",
      title: "یک کار مشخص بارها برنامه‌ریزی می‌شود و هر بار جا می‌ماند",
      evidence: `«${chronic.title}» در ${chronic.missedDays} روزِ مختلف برنامه ریخته شد و هر بار بدون انجام ماند.`,
      recommendation:
        "این کار دیگر یک برنامه نیست، یک اجتناب است: آن را به کوچک‌ترین قدم قابل‌انجام بشکن، زمان مشخص‌تری برایش بگذار، یا صادقانه از فهرست خارجش کن.",
    });
  }

  // 4 — blocked work piling up.
  if (a.tasks.blocked >= 3) {
    patterns.push({
      id: "BLOCKED_AGING",
      severity: "MEDIUM",
      title: "کارهای مسدود انباشته شده‌اند",
      evidence: `${a.tasks.blocked} تسک در وضعیت BLOCKED است.`,
      recommendation:
        "برای هر مسدود یک تصمیم بگیر: رفع موانع، تقسیم کار، یا کنسل صادقانه — BLOCKED باز، هزینهٔ ذهنی ثابت تولید می‌کند.",
    });
  }

  // 5 — the overdue backlog.
  if (a.tasks.overdue >= 5) {
    patterns.push({
      id: "OVERDUE_BACKLOG",
      severity: "HIGH",
      title: "کارهای گذشته‌ازمهلت جمع شده‌اند",
      evidence: `${a.tasks.overdue} تسک با مهلت گذشته هنوز باز است.`,
      recommendation:
        "در مرور هفتگی یک بارگذاری دوباره انجام بده: مهلت‌ها را واقع‌گرایانه جابه‌جا کن یا کارها را کنسل کن — فهرست گذشته‌ازمهلتِ رشدیکننده اعتماد به برنامه را می‌کشد.",
    });
  }

  // 6 — the agent keeps being rejected.
  if (a.agent.rejected >= 3 && a.agent.rejected > a.agent.executed) {
    patterns.push({
      id: "AGENT_REJECTED_STREAK",
      severity: "MEDIUM",
      title: "پیشنهادهای ایجنت پیاپی رد می‌شوند",
      evidence: `${a.agent.rejected} پیشنهاد رد شده در برابر ${a.agent.executed} اجرا شده در این بازه.`,
      recommendation:
        "سطح دسترسی ایجنت یا ترجیحاتش را با واقعیت روزهایت تنظیم کن — رد کردنِ تکراری یعنی پیشنهادها با شیوهٔ واقعی تو هم‌خوان نیست.",
    });
  }

  // 7 — pending suggestions rotting.
  if (a.agent.pendingStale >= 2) {
    patterns.push({
      id: "STALE_PENDING_ACTIONS",
      severity: "LOW",
      title: "پیشنهادهای بازِ ایجنت کهنه شده‌اند",
      evidence: `${a.agent.pendingStale} پیشنهاد بیش از ${STALE_PENDING_DAYS} روز در انتظار تصمیم است.`,
      recommendation:
        "هر پیشنهاد کهنه را یک‌بار برای همیشه تأیید یا رد کن تا صف تصمیم‌ها پاک بماند.",
    });
  }

  // 8 — rest days drifting into avoidance.
  if (a.plans.daysWithPlan >= 5 && a.plans.restDays / a.plans.daysWithPlan >= 0.4) {
    patterns.push({
      id: "REST_AVOIDANCE",
      severity: "MEDIUM",
      title: "سهم روزهای استراحت بیش از حد است",
      evidence: `${a.plans.restDays} روز استراحت از ${a.plans.daysWithPlan} روزِ دارای برنامه (${pct(rate(a.plans.restDays, a.plans.daysWithPlan))}).`,
      recommendation:
        "استراحت حق توست، اما اگر با تسک‌های سنگین هم‌زمان شده، الگوی اجتناب است — روزهای سخت را با قطعه‌های کوچک اداره کن، نه با حذف کامل برنامه.",
    });
  }

  // 9 — the direction is wrong.
  if (a.trend.direction === "WORSENING" && a.trend.secondHalfMissRate - a.trend.firstHalfMissRate >= 0.15) {
    patterns.push({
      id: "TREND_WORSENING",
      severity: "HIGH",
      title: "نرخ عدم انجام در نیمهٔ اخیر بدتر شده",
      evidence: `نرخ عدم انجام از ${pct(a.trend.firstHalfMissRate)} در نیمهٔ نخست بازه به ${pct(a.trend.secondHalfMissRate)} در نیمهٔ دوم رسیده است.`,
      recommendation:
        "روند افت را جدی بگیر: حجم برنامه‌ها را موقتاً کم کن و در مرور هفتگی ریشه را پیدا کن — ادامهٔ مسیر با همین حجم، شکست را عادی می‌کند.",
    });
  }

  // 10 — strategy failures have a dominant, actionable category.
  const top = a.attempts.topCategories[0];
  if (a.attempts.failed >= 3 && top) {
    patterns.push({
      id: "STRATEGY_FAILURE_DOMINANT",
      severity: "MEDIUM",
      title: `دستهٔ غالب شکست راهبردها: ${top.label}`,
      evidence: `${a.attempts.failed} تلاش راهبردی در این بازه شکست خورده؛ ${top.count} موردش در دستهٔ «${top.label}» بود.`,
      recommendation:
        "راهبرد بعدی را طوری بنویس که دقیقاً همین دسته را هدف بگیرد (مثلاً منبع مفقود را تهیه کن یا فرضیه را تست‌پذیر کن) — تکرار همان راهبرد با دستهٔ یکسان، شکست مشابه می‌سازد.",
    });
  }

  // The honest empty state — real zeros, not manufactured insight.
  if (patterns.length === 0) {
    patterns.push({
      id: "HEALTHY",
      severity: "INFO",
      title: "الگوی شکست معناداری دیده نمی‌شود",
      evidence: `در ${a.windowDays} روز گذشته: ${a.plans.planned} آیتم برنامه‌ریزی شد، ${a.plans.missed} مورد جا ماند؛ ${a.tasks.blocked} تسک مسدود و ${a.tasks.overdue} گذشته‌ازمهلت.`,
      recommendation:
        "همین روند را نگه دار — این لایه هر روز این تصویر را با دادهٔ واقعی بازخوانی می‌کند.",
    });
  }

  const order: Record<FailureSeverity, number> = { HIGH: 0, MEDIUM: 1, LOW: 2, INFO: 3 };
  return patterns.sort((x, y) => order[x.severity] - order[y.severity]);
}

/**
 * The real aggregation — one user's scope, bounded reads, honest zeros.
 * Only PAST plan days enter the ledger of misses: today's pending items are
 * not yet failures, and counting them would punish an unfinished day.
 */
export async function failureIntelligence(
  userId: string,
  timezone: string,
  windowDays = 30
): Promise<FailureIntelligenceDto> {
  const today = dayStringInTz(new Date(), timezone);
  const from = addDays(today, -(Math.max(7, Math.min(90, windowDays)) - 1));
  const fromInstant = startOfDayInTz(timezone, from);
  const staleCutoff = startOfDayInTz(timezone, addDays(today, -STALE_PENDING_DAYS));

  const [plans, statusGroups, overdue, agentGroups, agentStale, failedAttempts] = await Promise.all([
    // Past-day plans only, bounded by the window (≤ 90 rows, each with its items).
    db.dailyPlan.findMany({
      where: { userId, date: { gte: from, lt: today } },
      include: { items: true },
      orderBy: { date: "asc" },
    }),
    db.task.groupBy({ by: ["status"], where: { userId }, _count: { _all: true } }),
    db.task.count({
      where: { userId, dueDate: { lt: new Date() }, status: { notIn: ["DONE", "CANCELLED"] } },
    }),
    db.agentAction.groupBy({
      by: ["status"],
      where: { userId, createdAt: { gte: fromInstant } },
      _count: { _all: true },
    }),
    db.agentAction.count({
      where: { userId, status: "PENDING", createdAt: { lt: staleCutoff } },
    }),
    db.strategyAttempt.findMany({
      where: { userId, outcome: "FAILED", startedAt: { gte: fromInstant } },
      select: { failureCategory: true },
      take: ATTEMPTS_TAKE,
      orderBy: { startedAt: "desc" },
    }),
  ]);

  const bySource: { SYSTEM: SourceStat; USER: SourceStat } = {
    SYSTEM: emptySource(),
    USER: emptySource(),
  };
  let planned = 0;
  let done = 0;
  let missed = 0;
  let restDays = 0;
  const chronic = new Map<string, { title: string; missedDays: number; doneCount: number }>();

  for (const plan of plans) {
    if (plan.isRestDay) restDays += 1;
    let dayMissed = 0;
    let dayPlanned = 0;
    for (const item of plan.items) {
      const src = item.source === "USER" ? bySource.USER : bySource.SYSTEM;
      src.planned += 1;
      planned += 1;
      if (item.done) {
        done += 1;
        src.done += 1;
        if (item.taskId) {
          const row = chronic.get(item.taskId);
          if (row) row.doneCount += 1;
        }
      } else {
        missed += 1;
        dayMissed += 1;
        src.missed += 1;
        if (item.taskId) {
          const row = chronic.get(item.taskId);
          if (row) row.missedDays += 1;
          else chronic.set(item.taskId, { title: item.title, missedDays: 1, doneCount: 0 });
        }
      }
      dayPlanned += 1;
    }
  }

  const statusMap = new Map(statusGroups.map((g) => [g.status, g._count._all]));
  const agentMap = new Map(agentGroups.map((g) => [g.status, g._count._all]));
  const totalTasks = statusGroups.reduce((sum, g) => sum + g._count._all, 0);

  const categoryCounts = new Map<string, number>();
  let failed = 0;
  for (const attempt of failedAttempts) {
    failed += 1;
    if (attempt.failureCategory) {
      categoryCounts.set(attempt.failureCategory, (categoryCounts.get(attempt.failureCategory) ?? 0) + 1);
    }
  }
  const topCategories = Array.from(categoryCounts.entries())
    .sort((x, y) => y[1] - x[1])
    .slice(0, 3)
    .map(([category, count]) => ({
      category: category as FailureCategory,
      label: FAILURE_CATEGORY_LABELS[category as FailureCategory] ?? category,
      count,
    }));

  // Trend — the window split into two equal halves of PLAN DAYS (by date),
  // each half's own miss rate. Fewer than 4 planned days in either half is
  // not a trend; an honest STABLE with zero-rate halves is.
  const sorted = [...plans].sort((x, y) => x.date.localeCompare(y.date));
  const half = Math.floor(sorted.length / 2);
  const halfRate = (rows: typeof sorted): number => {
    const p = rows.reduce((s, r) => s + r.items.length, 0);
    const m = rows.reduce((s, r) => s + r.items.filter((it) => !it.done).length, 0);
    return rate(m, p);
  };
  let direction: FailureTrend["direction"] = "STABLE";
  let firstHalfMissRate = 0;
  let secondHalfMissRate = 0;
  if (sorted.length >= 8) {
    firstHalfMissRate = halfRate(sorted.slice(0, half));
    secondHalfMissRate = halfRate(sorted.slice(half));
    const delta = secondHalfMissRate - firstHalfMissRate;
    if (delta <= -0.05) direction = "IMPROVING";
    else if (delta >= 0.05) direction = "WORSENING";
  }

  const chronicMissedTasks: ChronicMissedTask[] = Array.from(chronic.entries())
    .map(([taskId, row]) => ({ taskId, ...row }))
    .filter((row) => row.missedDays >= 3 && row.doneCount === 0)
    .sort((x, y) => y.missedDays - x.missedDays)
    .slice(0, MAX_CHRONIC_TASKS);

  const aggregates: FailureAggregates = {
    windowDays: Math.max(7, Math.min(90, windowDays)),
    from,
    today,
    plans: {
      daysWithPlan: plans.length,
      restDays,
      planned,
      done,
      missed,
      missRate: rate(missed, planned),
    },
    bySource,
    chronicMissedTasks,
    tasks: {
      total: totalTasks,
      blocked: statusMap.get("BLOCKED") ?? 0,
      cancelled: statusMap.get("CANCELLED") ?? 0,
      overdue,
    },
    agent: {
      rejected: agentMap.get("REJECTED") ?? 0,
      executed: agentMap.get("EXECUTED") ?? 0,
      pending: agentMap.get("PENDING") ?? 0,
      pendingStale: agentStale,
    },
    attempts: { failed, topCategories },
    trend: { firstHalfMissRate, secondHalfMissRate, direction },
  };

  return {
    ...aggregates,
    patterns: deriveFailurePatterns(aggregates),
    generatedAt: new Date().toISOString(),
  };
}
