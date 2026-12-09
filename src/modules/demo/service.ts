/**
 * Demo workspace (decision #43) — one call that fills a brand-new account
 * with a coherent, LIVING sample workspace, so the user learns the product
 * on real-looking data instead of seven empty pages.
 *
 * Safety contract:
 *  - Marker-scoped: EVERY created row carries the DEMO_PREFIX in its title
 *    (or description for finance rows). «پاک‌سازی دادهٔ نمونه» deletes exactly
 *    those rows — the user's own data is never touched, by construction.
 *  - Refuses to double-seed: if demo rows already exist the seed answers a
 *    409 with honest Persian copy instead of stacking duplicates.
 *  - Real engine math: the sample idea score comes from the actual scoring
 *    engine (computeFinalScore), never hand-invented numbers.
 *  - Reminder-integrated: one sample task is due within hours and one is
 *    overdue, so the deadline-reminder flow demonstrates itself on the very
 *    first bell poll.
 */

import { ApiError } from "@/lib/api/response";
import { db } from "@/lib/db";
import { computeFinalScore } from "@/modules/scoring/engine";

export const DEMO_PREFIX = "نمونه — ";
export const DEMO_TAG = "نمونه";

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;
const fromNow = (ms: number) => new Date(Date.now() + ms);
const ago = (ms: number) => new Date(Date.now() - ms);

export interface DemoSeedCounts {
  ideas: number;
  ideasScored: number;
  projects: number;
  goals: number;
  phases: number;
  milestones: number;
  tasks: number;
  risks: number;
  evidence: number;
  decisions: number;
  finance: number;
  experiments: number;
}

export interface DemoClearCounts {
  ideas: number;
  projects: number;
  goals: number;
  phases: number;
  milestones: number;
  tasks: number;
  risks: number;
  evidence: number;
  decisions: number;
  finance: number;
  experiments: number;
  notifications: number;
}


async function demoRowExists(userId: string): Promise<boolean> {
  const one = await db.idea.findFirst({
    where: { userId, title: { startsWith: DEMO_PREFIX } },
    select: { id: true },
  });
  return one !== null;
}

/** Seed a full sample workspace. Throws an honest ApiError(409) on duplicate. */
export async function seedDemoWorkspace(userId: string): Promise<DemoSeedCounts> {
  if (await demoRowExists(userId)) {
    throw new ApiError(
      409,
      "DEMO_EXISTS",
      "دادهٔ نمونه از قبل موجود است؛ برای پاک‌سازی از دکمهٔ «پاک‌سازی دادهٔ نمونه» استفاده کنید."
    );
  }

  /* ── Ideas ─────────────────────────────────────────────────────────── */
  const mainIdea = await db.idea.create({
    data: {
      userId,
      title: `${DEMO_PREFIX}بازار آنلاین محصولات دست‌ساز ایرانی`,
      description:
        "پلتفرمی که سازندگان دست‌ساز ایرانی را مستقیم به خریداران وصل می‌کند؛ بدون واسطه‌های پر هزینهٔ سنتی.",
      problem: "سازندگان ماهر مشتری پیدا نمی‌کنند و خریداران به فروشگاه‌های عمومی با کالای بی‌کیفیت محدودند.",
      targetCustomer: "سازندگان ۲۵ تا ۴۵ ساله و خریداران دنبال‌کنندهٔ هدیه و دکور متمایز",
      revenueModel: "کمیسیون ۸٪ هر فروش + اشتراک ویترین حرفه‌ای",
      capitalNotes: "نیازمند سرمایهٔ کم؛ شروع با MVP بدون اپ موبایل",
      difficultyNotes: "چالش اصلی کیفیت‌پذیری سازندگان و لجستیک",
      riskNotes: "وابستگی به درگاه پرداخت و هزینهٔ جذب اولیه",
      category: "مارکت‌پلیس",
      tags: JSON.stringify([DEMO_TAG, "مارکت‌پلیس", "e-commerce"]),
      researchLinks: JSON.stringify([
        { title: "اندازهٔ بازار هدیه در ایران (نمونهٔ آموزشی)", url: "https://example.com/gift-market" },
      ]),
      status: "BACKLOG",
      intakeSource: "MANUAL",
    },
  });

  const secondIdea = await db.idea.create({
    data: {
      userId,
      title: `${DEMO_PREFIX}اشتراک ماهانهٔ بسته‌های DIY آموزشی`,
      description: "بستهٔ ماهانهٔ ساخت‌وساز آموزشی برای کودکان ۶ تا ۱۲ سال با ویدیوهای راهنما.",
      problem: "والدین دنبال سرگرمی آموزشی و دور از صفحه‌نمایش هستند.",
      targetCustomer: "والدین کودکان دبستانی شهری",
      revenueModel: "اشتراک ماهانه",
      category: "سازمانی",
      tags: JSON.stringify([DEMO_TAG, "اشتراک"]),
      status: "BACKLOG",
      intakeSource: "MANUAL",
    },
  });

  /* ── Score: computed by the REAL engine ────────────────────────────── */
  const scores = {
    revenue: 72,
    problemIntensity: 65,
    technicalFeasibility: 80,
    lowCapital: 75,
    automation: 60,
    customerReach: 68,
    testSpeed: 82,
    competitiveEdge: 55,
  } as const;
  const { finalScore } = computeFinalScore({ ...scores });
  await db.ideaScore.create({
    data: {
      ideaId: mainIdea.id,
      userId,
      ...scores,
      attractivenessScore: 70,
      profileFitScore: 73,
      evidenceScore: 22.5,
      finalScore,
      strengths: "سرمایهٔ کم، آزمون سریع، درد واقعی فروشنده‌ها",
      weaknesses: "کیفیت‌پذیری سازندگان و لجستیک هنوز حل نشده",
      costEstimate: "حدود ۱۵۰ میلیون ریال تا MVP",
      timeEstimate: "۸ هفته تا آزمون واقعی بازار",
      assumptions: "فرض فروش تکراری خریداران هدیه هنوز آزموده نشده",
      missingInfo: "نرخ پذیرش سازندگان و هزینهٔ واقعی جذب",
      risks: "رقابت با اینستاگرام به‌عنوان کانال مستقیم فروش",
      nextResearchAction: "مصاحبه با ۵ سازنده و پیش‌فروش ۱۰ محصول",
      rationale: "امتیاز نمونه بر پایهٔ ۸ معیار v2 و موتور واقعی امتیازدهی FocusOS محاسبه شده است.",
      source: "MANUAL",
    },
  });

  /* ── Project + structure ───────────────────────────────────────────── */
  const project = await db.project.create({
    data: {
      userId,
      ideaId: mainIdea.id,
      title: `${DEMO_PREFIX}راه‌اندازی بازار دست‌ساز`,
      description: "پروژهٔ اصلی نمونه: از MVP تا اولین فروش آنلاین.",
      role: "MAIN",
      status: "ACTIVE",
      continueCondition: "اگر تا ۶۰ روز ۱۰۰ کاربر ثبت‌نام کنند",
      reviseCondition: "اگر نرخ تبدیل زیر ۱٪ ماند، تغییر پیام ارزش",
      stopCondition: "اگر پس از ۹۰ روز هیچ فروشی نبود",
      costCap: "۲۰۰ میلیون ریال",
      targetMetric: "۱۰۰ کاربر و ۱۰ فروش در ۶۰ روز",
      reviewDeadline: fromNow(14 * DAY_MS),
      activatedAt: ago(12 * DAY_MS),
    },
  });

  const phase1 = await db.projectPhase.create({
    data: { userId, projectId: project.id, title: `${DEMO_PREFIX}آماده‌سازی`, order: 0, status: "DONE" },
  });
  const phase2 = await db.projectPhase.create({
    data: { userId, projectId: project.id, title: `${DEMO_PREFIX}راه‌اندازی`, order: 1, status: "OPEN" },
  });
  const milestone = await db.projectMilestone.create({
    data: {
      userId,
      projectId: project.id,
      title: `${DEMO_PREFIX}اولین فروش آنلاین`,
      description: "اولین سفارش واقعی از یک خریدار غریبه.",
      dueDate: fromNow(7 * DAY_MS),
      status: "OPEN",
    },
  });
  await db.projectGoal.create({
    data: {
      userId,
      projectId: project.id,
      title: `${DEMO_PREFIX}تکمیل کاتالوگ ۳۰ محصول`,
      done: true,
    },
  });
  await db.projectGoal.create({
    data: {
      userId,
      projectId: project.id,
      title: `${DEMO_PREFIX}جذب ۱۰۰ کاربر اول`,
      targetDate: fromNow(30 * DAY_MS),
      done: false,
    },
  });

  /* ── Tasks — one due within hours, one overdue (reminder demo) ─────── */
  const taskRows: Array<{
    title: string;
    status: string;
    dueDate?: Date;
    completedAt?: Date;
    estimatedMinutes?: number;
    actualMinutes?: number;
    priority?: string;
    notes?: string;
  }> = [
    { title: `${DEMO_PREFIX}مصاحبه با ۵ سازندهٔ منتخب`, status: "IN_PROGRESS", dueDate: fromNow(2 * HOUR_MS), estimatedMinutes: 120, actualMinutes: 60, priority: "HIGH" },
    { title: `${DEMO_PREFIX}تحلیل قیمت‌گذاری رقبا`, status: "TODO", dueDate: ago(1 * DAY_MS), estimatedMinutes: 90, priority: "MEDIUM", notes: "موعد گذشته؛ در اولین بازنگری هفتگی تصمیم بگیر." },
    { title: `${DEMO_PREFIX}طراحی صفحات اصلی فروشگاه`, status: "IN_PROGRESS", estimatedMinutes: 240, actualMinutes: 120 },
    { title: `${DEMO_PREFIX}ثبت دامنه و راه‌اندازی هاست`, status: "DONE", completedAt: ago(2 * DAY_MS), estimatedMinutes: 60, actualMinutes: 75 },
    { title: `${DEMO_PREFIX}پیاده‌سازی سبد خرید`, status: "TODO", estimatedMinutes: 180, priority: "HIGH" },
    { title: `${DEMO_PREFIX}تست درگاه پرداخت`, status: "BLOCKED", estimatedMinutes: 60, notes: "در انتظار تأیید پنل پرداخت نمونه." },
    { title: `${DEMO_PREFIX}کمپین اولیهٔ اینستاگرام`, status: "TODO", dueDate: fromNow(3 * DAY_MS), estimatedMinutes: 120 },
    { title: `${DEMO_PREFIX}نوشتن متن معرفی محصولات`, status: "DONE", completedAt: ago(1 * DAY_MS), estimatedMinutes: 90, actualMinutes: 80 },
  ];
  for (const t of taskRows) {
    await db.task.create({
      data: {
        userId,
        projectId: project.id,
        milestoneId: milestone.id,
        phaseId: t.status === "DONE" ? phase1.id : phase2.id,
        title: t.title,
        priority: t.priority ?? "MEDIUM",
        status: t.status,
        estimatedMinutes: t.estimatedMinutes ?? 60,
        actualMinutes: t.actualMinutes ?? 0,
        dueDate: t.dueDate ?? null,
        startDate: t.status === "IN_PROGRESS" ? ago(3 * DAY_MS) : null,
        completedAt: t.completedAt ?? null,
        notes: t.notes ?? "",
        acceptanceCriteria: "",
      },
    });
  }

  /* ── Risks ─────────────────────────────────────────────────────────── */
  const riskRows = [
    { title: `${DEMO_PREFIX}وابستگی به یک درگاه پرداخت`, probability: 3, impact: 4, status: "OPEN", mitigation: "یک درگاه جایگزین را از هفتهٔ اول تست کن." },
    { title: `${DEMO_PREFIX}هزینهٔ جذب بالاتر از برآورد`, probability: 4, impact: 3, status: "MONITORING", mitigation: "سقف هفتگی بودجهٔ تبلیغ تعیین کن." },
    { title: `${DEMO_PREFIX}کیفیت ناهمگون محصولات`, probability: 3, impact: 3, status: "OPEN", mitigation: "چک‌لیست پذیرش محصول بنویس." },
  ];
  for (const r of riskRows) {
    await db.risk.create({
      data: { userId, projectId: project.id, title: r.title, probability: r.probability, impact: r.impact, status: r.status, mitigation: r.mitigation, contingency: "", description: "" },
    });
  }

  /* ── Evidence ──────────────────────────────────────────────────────── */
  await db.evidence.create({
    data: {
      userId,
      projectId: project.id,
      type: "NOTE",
      title: `${DEMO_PREFIX}یادداشت مصاحبهٔ سه سازنده`,
      content: "هر سه سازنده گفتند بزرگ‌ترین دردشان «پیدا کردن مشتری» است نه تولید.",
    },
  });
  await db.evidence.create({
    data: {
      userId,
      projectId: project.id,
      type: "LINK",
      title: `${DEMO_PREFIX}گزارش بازار هدیه (پیوند نمونه)`,
      url: "https://example.com/gift-market",
      content: "پیوند نمونهٔ آموزشی؛ در دادهٔ واقعی جای منبع حقیقی می‌نشیند.",
    },
  });

  /* ── Decisions ─────────────────────────────────────────────────────── */
  await db.decision.create({
    data: {
      userId,
      projectId: project.id,
      kind: "GENERAL",
      title: `${DEMO_PREFIX}شروع فقط با یک دستهٔ محصول`,
      reason: "محدود کردن دامنه، کیفیت‌پذیری را ساده می‌کند.",
      evidence: "مصاحبه‌ها: دستهٔ ظروف و زیورآلات بیشترین استقبال را دارد.",
      rejectedOptions: "شروع با همهٔ دسته‌ها؛ مارکت باز کامل",
      expectedOutcome: "نرخ پذیرش سازندگان بالای ۶۰٪",
      status: "OPEN",
      evaluateAt: fromNow(7 * DAY_MS),
    },
  });
  await db.decision.create({
    data: {
      userId,
      projectId: project.id,
      kind: "GENERAL",
      title: `${DEMO_PREFIX}فروش مستقیم به‌جای مزایده`,
      reason: "مزایده اعتماد اولیه را کم می‌کند.",
      evidence: "پیش‌فروش ۱۰ محصول با قیمت ثابت موفق بود.",
      expectedOutcome: "اولین فروش در ۳۰ روز",
      actualOutcome: "اولین فروش در روز ۲۱ اتفاق افتاد.",
      status: "EVALUATED",
    },
  });

  /* ── Finance — strict six-way separation demo ──────────────────────── */
  const financeRows: Array<{
    type: string;
    kind: string;
    amount: number;
    category: string;
    description: string;
    occurredAt: Date;
  }> = [
    { type: "EXPENSE", kind: "ACTUAL", amount: 12_000_000, category: "زیرساخت", description: `${DEMO_PREFIX}دامنه و هاست`, occurredAt: ago(10 * DAY_MS) },
    { type: "EXPENSE", kind: "ACTUAL", amount: 8_500_000, category: "بازاریابی", description: `${DEMO_PREFIX}تبلیغ اینستاگرام مرحلهٔ اول`, occurredAt: ago(4 * DAY_MS) },
    { type: "INCOME", kind: "ACTUAL", amount: 24_000_000, category: "فروش", description: `${DEMO_PREFIX}پیش‌فروش ۱۰ محصول`, occurredAt: ago(3 * DAY_MS) },
    { type: "EXPENSE", kind: "ESTIMATED", amount: 15_000_000, category: "بازاریابی", description: `${DEMO_PREFIX}بودجهٔ مرحلهٔ دوم تبلیغ`, occurredAt: fromNow(5 * DAY_MS) },
    { type: "INCOME", kind: "ESTIMATED", amount: 40_000_000, category: "فروش", description: `${DEMO_PREFIX}فروش ماه آینده`, occurredAt: fromNow(20 * DAY_MS) },
    { type: "INCOME", kind: "POTENTIAL", amount: 90_000_000, category: "فروش", description: `${DEMO_PREFIX}قرارداد فروشگاهی فرضی`, occurredAt: fromNow(40 * DAY_MS) },
  ];
  for (const f of financeRows) {
    await db.financialTransaction.create({
      data: { userId, projectId: project.id, type: f.type, kind: f.kind, amount: f.amount, currency: "IRR", category: f.category, description: f.description, occurredAt: f.occurredAt, status: "COMPLETED", source: "" },
    });
  }

  /* ── Experiments ───────────────────────────────────────────────────── */
  await db.experiment.create({
    data: {
      userId,
      projectId: project.id,
      title: `${DEMO_PREFIX}پیش‌فروش ۱۰ محصول`,
      hypothesis: "اگر ۱۰ محصول پیش‌فروش شود، تقاضا واقعی است.",
      method: "پیج اینستاگرام + ثبت‌نام دستی",
      metricTarget: "۱۰ سفارش در ۲ هفته",
      result: "۱۰ سفارش در ۱۲ روز — فرضیه تأیید شد.",
      costNotes: "هزینهٔ تبلیغ ۵ میلیون ریال",
      status: "DONE",
      startedAt: ago(16 * DAY_MS),
      endedAt: ago(3 * DAY_MS),
    },
  });
  await db.experiment.create({
    data: {
      userId,
      projectId: project.id,
      title: `${DEMO_PREFIX}آزمون دو پیام صفحهٔ فرود`,
      hypothesis: "پیام «هدیهٔ متمایز» بهتر از «حمایت از سازنده» تبدیل می‌کند.",
      method: "دو نسخهٔ صفحهٔ فرود با تقسیم ترافیک",
      metricTarget: "نرخ ثبت‌نام بالای ۳٪ در یک نسخه",
      status: "RUNNING",
      startedAt: ago(2 * DAY_MS),
    },
  });

  return {
    ideas: 2,
    ideasScored: 1,
    projects: 1,
    goals: 2,
    phases: 2,
    milestones: 1,
    tasks: taskRows.length,
    risks: riskRows.length,
    evidence: 2,
    decisions: 2,
    finance: financeRows.length,
    experiments: 2,
  };
}

/** Delete exactly the marker-scoped demo rows; returns honest per-model counts. */
export async function clearDemoWorkspace(userId: string): Promise<DemoClearCounts> {
  // Ids must be collected BEFORE deletion for the notification cleanup.
  const demoIdeas = await db.idea.findMany({
    where: { userId, title: { startsWith: DEMO_PREFIX } },
    select: { id: true },
  });
  const demoTasks = await db.task.findMany({
    where: { userId, title: { startsWith: DEMO_PREFIX } },
    select: { id: true },
  });
  const demoTaskIds = demoTasks.map((t) => t.id);

  const tasks = await db.task.deleteMany({ where: { userId, title: { startsWith: DEMO_PREFIX } } });
  const milestones = await db.projectMilestone.deleteMany({ where: { userId, title: { startsWith: DEMO_PREFIX } } });
  const phases = await db.projectPhase.deleteMany({ where: { userId, title: { startsWith: DEMO_PREFIX } } });
  const goals = await db.projectGoal.deleteMany({ where: { userId, title: { startsWith: DEMO_PREFIX } } });
  const risks = await db.risk.deleteMany({ where: { userId, title: { startsWith: DEMO_PREFIX } } });
  const evidence = await db.evidence.deleteMany({ where: { userId, title: { startsWith: DEMO_PREFIX } } });
  const decisions = await db.decision.deleteMany({ where: { userId, title: { startsWith: DEMO_PREFIX } } });
  const finance = await db.financialTransaction.deleteMany({ where: { userId, description: { startsWith: DEMO_PREFIX } } });
  const experiments = await db.experiment.deleteMany({ where: { userId, title: { startsWith: DEMO_PREFIX } } });
  const projects = await db.project.deleteMany({ where: { userId, title: { startsWith: DEMO_PREFIX } } });
  const ideas = await db.idea.deleteMany({ where: { userId, title: { startsWith: DEMO_PREFIX } } });

  // Radar analyses bound to demo ideas (defensive: the seed never creates
  // them, but a user may have run the radar against a demo idea).
  if (demoIdeas.length > 0) {
    await db.radarAnalysis.deleteMany({
      where: {
        userId,
        OR: [
          { ideaId: { in: demoIdeas.map((i) => i.id) } },
          { ideaTitle: { startsWith: DEMO_PREFIX } },
        ],
      },
    });
  }

  // Reminder notifications bound to deleted demo tasks would otherwise point
  // at ghosts forever.
  let notifications = 0;
  if (demoTaskIds.length > 0) {
    const deleted = await db.notification.deleteMany({
      where: { userId, relatedId: { in: demoTaskIds }, type: { in: ["TASK_DUE_SOON", "TASK_OVERDUE"] } },
    });
    notifications = deleted.count;
  }

  return {
    ideas: ideas.count,
    projects: projects.count,
    goals: goals.count,
    phases: phases.count,
    milestones: milestones.count,
    tasks: tasks.count,
    risks: risks.count,
    evidence: evidence.count,
    decisions: decisions.count,
    finance: finance.count,
    experiments: experiments.count,
    notifications,
  };
}

/** True when the user currently has demo rows (settings card state). */
export async function hasDemoData(userId: string): Promise<boolean> {
  const one = await db.idea.findFirst({
    where: { userId, title: { startsWith: DEMO_PREFIX } },
    select: { id: true },
  });
  return one !== null;
}
