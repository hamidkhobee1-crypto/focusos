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
  /** §5.4 momentum ledger — real activity, silence, switching, scope. */
  momentum: MomentumStats;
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

/**
 * Momentum ledger (P2-W8 — master prompt §5.4 «Momentum Recovery»). The
 * audit finding this closes: a user who went COMPLETELY silent — no plans,
 * no completions, no time entries — used to get the HEALTHY badge, because
 * every miss-rate denominator was zero. Silence rendered as health was the
 * lie by omission. Everything below is derived from REAL rows only:
 *  - markers inside the window (done plan items, time entries, task
 *    completions — the three real activity surfaces);
 *  - lastActivityAt across ALL time (max of the four surfaces: completedAt,
 *    the newest done-bearing plan day, the last time entry, the last DONE
 *    task);
 *  - silenceDays — full days of total silence ending today (0 = active
 *    today); before the first-ever activity the account age is the
 *    reference, so a brand-new account is «quiet from the start», not
 *    «suddenly inactive»;
 *  - switchingDays — days where ≥ SWITCH_DISTINCT_TASKS DISTINCT tasks were
 *    really touched (time entries), the §5.4 «repeated task switching»;
 *  - scope — the MAIN+ACTIVE project's window ledger: tasks created vs
 *    tasks completed, the §5.4 «repeated scope expansion»;
 *  - smallestOpenTask — the REAL smallest open TODO slice of the active
 *    project, so the recovery recommendation names one concrete step
 *    (§5.4: a small, realistic action — never a motivational phrase).
 */
export interface MomentumStats {
  donePlanItems: number;
  timeEntries: number;
  completedTasks: number;
  /** real activity markers inside the window (the three counts summed). */
  markers: number;
  lastActivityAt: string | null;
  silenceDays: number;
  accountAgeDays: number;
  switchingDays: number;
  touchDays: number;
  scope: { projectId: string; created: number; completed: number } | null;
  smallestOpenTask: { title: string; estimatedMinutes: number } | null;
}

/** §5.4 «unusual inactivity» — total silence younger than this is a new
 * account finding its feet, not a momentum failure. Fixed, named, pinned. */
export const SILENCE_MIN_ACCOUNT_DAYS = 14;
/** A «switching day»: this many DISTINCT tasks really touched in one day. */
export const SWITCH_DISTINCT_TASKS = 4;
/** Task switching is a pattern only when it repeats AND dominates the real
 * work days — a single scattered day is a bad Tuesday, not a pattern. */
export const SWITCH_MIN_DAYS = 3;
export const SWITCH_MIN_SHARE = 0.5;
/** §5.4 «repeated scope expansion»: enough new work to matter, and at least
 * twice as much created as completed — the treadmill signature. */
export const SCOPE_CREATED_MIN = 8;
export const SCOPE_RATIO = 2;
/** Bounded read for the time-entry scan (small rows; 1000 covers ~8 months
 * of daily focus work and keeps the query honest). */
const TIME_ENTRIES_TAKE = 1000;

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
 * The momentum ledger — PURE, no I/O. Turns real row facts (counts, the
 * three last-activity instants, the account creation instant) into the
 * MomentumStats the pattern engine consumes. Timezone-independent by
 * construction: recency lives in whole UTC days, the only unit silence can
 * be measured in honestly across a user's tz.
 */
export function momentumFromRows(input: {
  now: Date;
  accountCreatedAt: Date;
  windowDonePlanItems: number;
  windowTimeEntries: Array<{ taskId: string | null; startedAt: Date }>;
  windowCompletedTasks: number;
  lastPlanItemDoneAt: Date | null;
  /** The planned day of the newest plan holding a done item — covers done
   * rows whose completedAt is absent (manual/legacy completions). */
  lastDonePlanDayAt: Date | null;
  lastTimeEntryAt: Date | null;
  lastDoneTaskAt: Date | null;
  scope: { projectId: string; created: number; completed: number } | null;
  smallestOpenTask: { title: string; estimatedMinutes: number } | null;
}): MomentumStats {
  const DAY = 86_400_000;
  const lastActivityAt =
    [input.lastPlanItemDoneAt, input.lastDonePlanDayAt, input.lastTimeEntryAt, input.lastDoneTaskAt]
      .filter((d): d is Date => d !== null)
      .sort((a, b) => b.getTime() - a.getTime())[0] ?? null;
  const reference = lastActivityAt ?? input.accountCreatedAt;
  const silenceDays = Math.max(0, Math.floor((input.now.getTime() - reference.getTime()) / DAY));
  const accountAgeDays = Math.max(
    0,
    Math.floor((input.now.getTime() - input.accountCreatedAt.getTime()) / DAY)
  );
  // Touch map: day (UTC) → distinct real taskIds with a time entry that day.
  const byDay = new Map<string, Set<string>>();
  for (const entry of input.windowTimeEntries) {
    if (!entry.taskId) continue;
    const day = entry.startedAt.toISOString().slice(0, 10);
    const set = byDay.get(day);
    if (set) set.add(entry.taskId);
    else byDay.set(day, new Set([entry.taskId]));
  }
  let switchingDays = 0;
  let touchDays = 0;
  for (const tasks of byDay.values()) {
    touchDays += 1;
    if (tasks.size >= SWITCH_DISTINCT_TASKS) switchingDays += 1;
  }
  return {
    donePlanItems: input.windowDonePlanItems,
    timeEntries: input.windowTimeEntries.length,
    completedTasks: input.windowCompletedTasks,
    markers: input.windowDonePlanItems + input.windowTimeEntries.length + input.windowCompletedTasks,
    lastActivityAt: lastActivityAt ? lastActivityAt.toISOString() : null,
    silenceDays,
    accountAgeDays,
    switchingDays,
    touchDays,
    scope: input.scope,
    smallestOpenTask: input.smallestOpenTask,
  };
}

const momentumRecap = (m: MomentumStats): string =>
  `در ${m.accountAgeDays} روزِ عمر حساب: آخرین فعالیت واقعی ${m.lastActivityAt ? `${m.silenceDays} روز پیش` : "هرگز ثبت نشده"}`;

/**
 * The pattern engine — PURE, no I/O, so it is unit-testable against synthetic
 * aggregates. Thresholds are conservative on purpose: a pattern that fires
 * on noise teaches the user to ignore patterns.
 */
export function deriveFailurePatterns(a: FailureAggregates): FailurePattern[] {
  const patterns: FailurePattern[] = [];
  const m = a.momentum;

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

  // 11 — §5.4 «unusual inactivity»: the account was alive once, then total
  // silence. The audit finding this closes: every miss denominator was zero,
  // so the old engine handed a HEALTHY badge to a user who vanished. Silence
  // is a finding, not health.
  if (m.markers === 0 && m.accountAgeDays >= SILENCE_MIN_ACCOUNT_DAYS && m.lastActivityAt !== null) {
    const step = m.smallestOpenTask;
    patterns.push({
      id: "INACTIVITY_SILENCE",
      severity: "HIGH",
      title: `شتاب متوقف شده — ${m.silenceDays} روزِ سکوت کامل`,
      evidence: `${momentumRecap(m)}؛ در ${a.windowDays} روز گذشته هیچ تکمیل، ثبت زمان یا تسک بسته‌شده‌ای وجود ندارد.`,
      recommendation: step
        ? `فقط یک اقدام کوچکِ واقعی: «${step.title}» را در حدود ${step.estimatedMinutes} دقیقه اجرا کن — همین یک قطعه، شکست سکوت است؛ شعار و انگیزه نه.`
        : "اولین مورد رجیستر ناتمام‌ها را اجرا کن — یک قطعهٔ کوچک واقعی امروز، نه یک برنامهٔ بزرگ فردا.",
    });
  }

  // 12 — §5.4 silence from the start: an old-enough account that has never
  // produced a single real marker. Not an error, not health — an honest
  // starting line.
  if (m.markers === 0 && m.accountAgeDays >= SILENCE_MIN_ACCOUNT_DAYS && m.lastActivityAt === null) {
    const step = m.smallestOpenTask;
    patterns.push({
      id: "SILENT_START",
      severity: "LOW",
      title: `${m.accountAgeDays} روز حساب، بدون حتی یک فعالیت ثبت‌شده`,
      evidence: `${momentumRecap(m)}؛ هیچ تکمیل، ثبت زمان یا تسک بسته‌شده‌ای در کل عمر حساب دیده نمی‌شود.`,
      recommendation: step
        ? `شروع واقعی با کوچک‌ترین قطعه: «${step.title}» (${step.estimatedMinutes} دقیقه) — امروز، نه بعد از آماده‌شدنِ کاملتر.`
        : "اولین ایده را ثبت کن و کوچک‌ترین گام اجرایی‌اش را برای امروز بگذار — این لایه از همان دادهٔ واقعی شروع به حرف‌زدن می‌کند.",
    });
  }

  // 13 — a brand-new quiet account is NOT «healthy»; it is an empty ledger
  // waiting for its first real rows. Same zeros, honest name.
  if (m.markers === 0 && m.accountAgeDays < SILENCE_MIN_ACCOUNT_DAYS) {
    patterns.push({
      id: "EMPTY_LEDGER",
      severity: "INFO",
      title: "دفترچه تازه است و هنوز داده‌ای ثبت نشده",
      evidence: `حساب ${m.accountAgeDays} روز پیش ساخته شد؛ در ${a.windowDays} روز گذشته: ${a.plans.planned} آیتم برنامه‌ریزی شد، ${a.plans.missed} جا ماند، ${m.markers} نشانگر فعالیت واقعی.`,
      recommendation:
        "امروز یک آیتم برنامهٔ روزانه بساز و همان را اجرا کن — تا دادهٔ واقعی ثبت نشود، این لایه چیزی برای گفتن ندارد و چیزی جعل نمی‌کند.",
    });
  }

  // 14 — §5.4 «repeated task switching»: many distinct tasks touched per real
  // work day, repeatedly. Evidence-based: only days with REAL time entries
  // count, and the share must dominate the touch days.
  if (m.touchDays > 0 && m.switchingDays >= SWITCH_MIN_DAYS && m.switchingDays / m.touchDays >= SWITCH_MIN_SHARE) {
    patterns.push({
      id: "TASK_SWITCHING",
      severity: "MEDIUM",
      title: "جابه‌جایی مکرر بین تسک‌ها",
      evidence: `در ${m.switchingDays} از ${m.touchDays} روزِ کارِ واقعیِ ${a.windowDays} روزِ گذشته، دست‌کم ${SWITCH_DISTINCT_TASKS} تسک متفاوت لمس شده (${pct(Math.round((m.switchingDays / m.touchDays) * 100) / 100)} روزهای دارای ثبت زمان).`,
      recommendation:
        "امروز فقط یک تسک را جلو ببر — نخستین پیشنهاد موتور برنامهٔ روزانه همیشه مشخص است — و بقیه را عمداً به فردا بسپار؛ تکمیل یک کار بهتر از لمس پنج کار است.",
    });
  }

  // 15 — §5.4 «repeated scope expansion»: the active project's window ledger
  // shows at least SCOPE_CREATED_MIN new tasks and at least twice as much
  // created as completed — the treadmill that quietly kills MVDs.
  if (m.scope && m.scope.created >= SCOPE_CREATED_MIN && m.scope.created >= SCOPE_RATIO * m.scope.completed) {
    patterns.push({
      id: "SCOPE_EXPANSION",
      severity: "MEDIUM",
      title: "گسترش دامنه از اجرا جلو زده است",
      evidence: `پروژهٔ فعال در ${a.windowDays} روزِ گذشته ${m.scope.created} تسک تازه گرفت و فقط ${m.scope.completed} تسک بست — نسبت ${SCOPE_RATIO}:۱ به نفع افزودن.`,
      recommendation:
        "در جلسهٔ دفاع هفتگی صادقانه فیلتر کن: کدام‌یک از این تسک‌های تازه واقعاً به تحویل حداقلیِ همین نسخه می‌رسد؟ بقیه با دلیل، به نسخهٔ بعد منتقل شوند.",
    });
  }

  // The honest empty state — real zeros, not manufactured insight. HEALTHY
  // is EARNED by real activity inside the window: a silent account is a
  // §5.4 finding (rules 11–13), never a clean bill of health.
  if (patterns.length === 0 && m.markers > 0) {
    patterns.push({
      id: "HEALTHY",
      severity: "INFO",
      title: "الگوی شکست معناداری دیده نمی‌شود",
      evidence: `در ${a.windowDays} روز گذشته: ${a.plans.planned} آیتم برنامه‌ریزی شد، ${a.plans.missed} مورد جا ماند؛ ${a.tasks.blocked} تسک مسدود و ${a.tasks.overdue} گذشته‌ازمهلت؛ ${m.markers} نشانگر فعالیت واقعی ثبت شده است.`,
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

  const [plans, statusGroups, overdue, agentGroups, agentStale, failedAttempts, user, windowTimeEntries, lastPlanDone, lastDonePlan, lastTimeEntry, lastDoneTask, windowCompletedTasks, activeProject, scopeCreated, scopeCompleted, smallestOpen] = await Promise.all([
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
    // §5.4 momentum — nine bounded, parallel, userId-scoped reads. The user
    // row anchors the account age; the three last-activity instants define
    // silence across ALL time; the window counts feed the markers; the
    // MAIN+ACTIVE project ledger feeds scope; the smallest open TODO slice
    // makes the recovery recommendation concrete. No new engine — these are
    // the same tables the rest of this module already reads.
    db.user.findUnique({ where: { id: userId }, select: { createdAt: true } }),
    db.timeEntry.findMany({
      where: { userId, startedAt: { gte: fromInstant } },
      select: { taskId: true, startedAt: true },
      take: TIME_ENTRIES_TAKE,
      orderBy: { startedAt: "desc" },
    }),
    db.dailyPlanItem.findFirst({
      where: { done: true, completedAt: { not: null }, plan: { userId } },
      orderBy: { completedAt: "desc" },
      select: { completedAt: true },
    }),
    db.dailyPlan.findFirst({
      where: { userId, items: { some: { done: true } } },
      orderBy: { date: "desc" },
      select: { date: true },
    }),
    db.timeEntry.findFirst({
      where: { userId },
      orderBy: { startedAt: "desc" },
      select: { startedAt: true },
    }),
    db.task.findFirst({
      where: { userId, status: "DONE" },
      orderBy: { updatedAt: "desc" },
      select: { updatedAt: true },
    }),
    db.task.count({ where: { userId, status: "DONE", updatedAt: { gte: fromInstant } } }),
    db.project.findFirst({
      where: { userId, role: "MAIN", status: "ACTIVE" },
      select: { id: true },
      orderBy: { updatedAt: "desc" },
    }),
    db.task.count({
      where: { userId, createdAt: { gte: fromInstant }, project: { userId, role: "MAIN", status: "ACTIVE" } },
    }),
    db.task.count({
      where: { userId, status: "DONE", updatedAt: { gte: fromInstant }, project: { userId, role: "MAIN", status: "ACTIVE" } },
    }),
    db.task.findFirst({
      where: { userId, status: "TODO", project: { userId, role: "MAIN", status: "ACTIVE" } },
      orderBy: { estimatedMinutes: "asc" },
      select: { title: true, estimatedMinutes: true },
    }),
  ]);

  if (!user) {
    // The account vanished mid-request: nothing honest can be derived about
    // a non-existent user. The planner absorbs this (feedback = null) and
    // the insights route surfaces it like any other hard failure.
    throw new Error("failureIntelligence: user not found");
  }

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

  const momentum = momentumFromRows({
    now: new Date(),
    accountCreatedAt: user.createdAt,
    windowDonePlanItems: done,
    windowTimeEntries,
    windowCompletedTasks,
    lastPlanItemDoneAt: lastPlanDone?.completedAt ?? null,
    lastDonePlanDayAt: lastDonePlan?.date ? startOfDayInTz(timezone, lastDonePlan.date) : null,
    lastTimeEntryAt: lastTimeEntry?.startedAt ?? null,
    lastDoneTaskAt: lastDoneTask?.updatedAt ?? null,
    scope: activeProject
      ? { projectId: activeProject.id, created: scopeCreated, completed: scopeCompleted }
      : null,
    smallestOpenTask: smallestOpen
      ? { title: smallestOpen.title, estimatedMinutes: smallestOpen.estimatedMinutes }
      : null,
  });

  const aggregates: FailureAggregates = {
    windowDays: Math.max(7, Math.min(90, windowDays)),
    from,
    today,
    momentum,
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
