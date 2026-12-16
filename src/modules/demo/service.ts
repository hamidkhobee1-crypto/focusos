/**
 * Demo workspace (decision #43, rewritten by decision #64) — one call that
 * fills a brand-new account with the sample project the owner asked for:
 * FocusOS ITSELF, «از صفر تا صد», completely filled with every detail.
 *
 * Owner request (#64): «خود پروژه FocusOS را از صفر تا صد به عنوان پروژهٔ
 * نمونه قرار بده با تمام جزئیاتش، کامل پر و کامل شده.»
 *
 * Safety contract (unchanged, non-negotiable):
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
 *  - Honesty on deep fields: the deep profile (revenue paths / features /
 *    competitors) is filled COMPLETELY but marked as sample data; competitor
 *    entries carry real, live URLs where verified and stay url-empty (=
 *    honestly unverified provenance) where generic. fieldSources is left at
 *    its honest default — the demo never fabricates provenance tags.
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
  launchItems: number;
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
  launchItems: number;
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
    // Partial-seed self-heal (live finding, wave #65): a DB-timeout window can
    // land a PARTIAL demo — the marker ideas commit while later rows are lost
    // to the documented 5s DB_TIMEOUT. Refusing with 409 would strand the
    // owner with a half-built sample, so the product's own marker-scoped
    // clear runs first and the seed replays fresh. A COMPLETE demo (seeded
    // down to its last entity, the post-launch items) still answers the
    // honest 409 — double-seeding is never stacked.
    const launchItems = await db.launchItem.count({
      where: { userId, title: { startsWith: DEMO_PREFIX } },
    });
    if (launchItems === 0) {
      await clearDemoWorkspace(userId);
    } else {
      throw new ApiError(
        409,
        "DEMO_EXISTS",
        "دادهٔ نمونه از قبل موجود است؛ برای پاک‌سازی از دکمهٔ «پاک‌سازی دادهٔ نمونه» استفاده کنید."
      );
    }
  }

  /* ── Ideas — FocusOS itself, from zero to hundred ──────────────────── */
  const mainIdea = await db.idea.create({
    data: {
      userId,
      title: `${DEMO_PREFIX}FocusOS — پلتفرم اعتبارسنجی هوشمند ایده‌های استارتاپی`,
      description:
        "از جملهٔ ایده تا تصمیم: ثبت ایده با دو مسیر، امتیازدهی ۸ معیاره، تحقیق بازار از وب واقعی، برنامه‌ریز روزانه و مالی شش‌بخشی — همه با قرارداد صداقت AI و دادهٔ صادقانه.",
      problem:
        "بنیان‌گذاران ایده را با حس غریزی یا گزارش‌های ساختگی می‌سنجند و بدون موتور اجرا و اقدام روزانه رها می‌کنند.",
      targetCustomer: "بنیان‌گذاران فارسی‌زبان و تیم‌های کوچک در فاز صفر تا عرضهٔ محصول",
      revenueModel: "اشتراک ماهانهٔ SaaS + لایهٔ مصرفی هوش مصنوعی",
      capitalNotes:
        "بدون سرمایهٔ خارجی؛ زیرساخت روی پلن‌های رایگان (Cloudflare Workers/Turso) و هزینه فقط دامنه و بازاریابی",
      difficultyNotes: "چالش اصلی صحت خروجی AI (هالوسینیشن) و ماندگاری کاربر در ماه‌های اول",
      riskNotes: "وابستگی به سرویس‌های بیرونی (دیتابیس/AI gateway) و رقابت با ابزارهای عمومی مدیریت پروژه",
      category: "SaaS هوشمند",
      tags: JSON.stringify([DEMO_TAG, "AI", "SaaS", "اعتبارسنجی ایده"]),
      researchLinks: JSON.stringify([
        { title: "مخزن عمومی FocusOS", url: "https://github.com/hamidkhobee1-crypto/focusos" },
        { title: "نسخهٔ زندهٔ محصول", url: "https://focusos.hamid-khobee1.workers.dev" },
      ]),
      // Deep profile (wave 57 fields) — COMPLETELY filled, as the sample.
      revenuePaths: JSON.stringify([
        {
          model: "اشتراک ماهانهٔ SaaS",
          pricing: "سه پلن پایه/حرفه‌ای/تیمی با پرداخت ماهانه یا سالانه",
          notes: "راه اصلی درآمد؛ سقف رشد با تعداد کاربر فعال و ماندگاری بسته می‌شود.",
        },
        {
          model: "لایهٔ مصرفی هوش مصنوعی",
          pricing: "بستهٔ اعتبار برای تحقیق بازار و مصرف AI",
          notes: "حاشیهٔ سود باید شفاف محاسبه شود؛ هزینهٔ واقعی API پایهٔ قیمت‌گذاری است.",
        },
        {
          model: "قرارداد تیمی/سازمانی",
          pricing: "قیمت‌گذاری قراردادی برای تیم‌های چندنفره",
          notes: "کم‌مقیاس اما اعتبارسنجی تقاضای سازمانی؛ بعد از ۱۰۰ کاربر فعال آزموده می‌شود.",
        },
      ]),
      features: JSON.stringify([
        { title: "ثبت ایده با دو مسیر", detail: "جملهٔ هوشمند + فرم کامل، با پیش‌نمایش واقعی پیش از ذخیره" },
        { title: "پروفایل عمیق ایده", detail: "راه‌های درآمدی با قیمت‌گذاری، فهرست امکانات، رقبا با مزایا/معایب" },
        { title: "موتور امتیازدهی ۸ معیاره", detail: "وزن‌های ثابت v2 با آستانهٔ ۷۰ — بدون عدد ساختگی" },
        { title: "رادار فرصت و تحقیق بازار", detail: "جستجوی وب واقعی با برچسب تازگی منابع و تاریخچهٔ تحقیق" },
        { title: "اقدام امروز با منابع احتمالی", detail: "سه اقدام مهم + «چرا» + راه انجام + پیوندهای جستجوی واقعی" },
        { title: "جلسهٔ تمرکز و آمار اجرا", detail: "بازه‌های ۵ تا ۲۴۰ دقیقه با نمودار روند واقعی" },
        { title: "مالی شش‌بخشی", detail: "هزینه/درآمد × واقعی/تخمینی/بالقوه با جداسازی سخت" },
        { title: "شواهد، ریسک و تصمیمات", detail: "با provenance هفت‌برچسبی و راهنمای صوتی فارسی" },
      ]),
      competitors: JSON.stringify([
        {
          name: "ValidatorAI",
          url: "https://validatorai.com",
          capabilities: "تحلیل خودکار ایده با هوش مصنوعی و گزارش اولیهٔ بازار",
          pros: "ورود ساده، بدون هزینهٔ اولیه، پاسخ سریع",
          cons: "گزارش عمومی و یک‌باره؛ بدون موتور اجرا، برنامه‌ریز روزانه و تقویم جلالی",
        },
        {
          name: "IdeasAI",
          url: "https://www.ideasai.com",
          capabilities: "تولید ایده با هوش مصنوعی بر پایهٔ پایگاه دادهٔ استارتاپ‌ها",
          pros: "منبع خوب برای ایده‌پردازی و الهام",
          cons: "تمرکز بر تولید ایده است نه اعتبارسنجی و اجرای واقعی ایده",
        },
        {
          name: "ابزارهای عمومی مدیریت پروژه",
          url: "",
          capabilities: "برد وظیفه و یادداشت عمومی",
          pros: "جامع و شناخته‌شده",
          cons: "بدون موتور اعتبارسنجی، امتیازدهی و تحقیق بازار؛ چیدمان کامل دستی",
        },
      ]),
      status: "BACKLOG",
      intakeSource: "MANUAL",
    },
  });

  const secondIdea = await db.idea.create({
    data: {
      userId,
      title: `${DEMO_PREFIX}FocusOS Lite — نسخهٔ موبایل آفلاین‌پذیر`,
      description: "PWA سبک با حالت آفلاین برای ثبت سریع ایده و اقدام روزانه در هر لحظه.",
      problem: "در سفر یا قطع اینترنت، دسترسی به هستهٔ اجرا قطع می‌شود و اقدام ثبت نمی‌شود.",
      targetCustomer: "کاربران موبایل‌محور و بنیان‌گذاران در حال سفر",
      revenueModel: "رایگان؛ دروازهٔ ورود به اشتراک اصلی",
      category: "ابزار",
      tags: JSON.stringify([DEMO_TAG, "PWA", "موبایل"]),
      status: "BACKLOG",
      intakeSource: "MANUAL",
    },
  });

  /* ── Score: computed by the REAL engine ────────────────────────────── */
  const scores = {
    revenue: 78,
    problemIntensity: 82,
    technicalFeasibility: 86,
    lowCapital: 90,
    automation: 74,
    customerReach: 62,
    testSpeed: 84,
    competitiveEdge: 66,
  } as const;
  const { finalScore } = computeFinalScore({ ...scores });
  await db.ideaScore.create({
    data: {
      ideaId: mainIdea.id,
      userId,
      ...scores,
      attractivenessScore: 74,
      profileFitScore: 81,
      evidenceScore: 41.7,
      finalScore,
      strengths: "هزینهٔ صفر زیرساخت، آزمون سریع فرضیه‌ها، درد واقعی بنیان‌گذاران فارسی‌زبان",
      weaknesses: "ماندگاری ۹۰ روزهٔ کاربر و صحت بلندمدت خروجی AI هنوز کاملاً آزموده نشده",
      costEstimate: "زیر ۳۰۰ میلیون ریال تا عرضهٔ عمومی (فقط دامنه و بازاریابی)",
      timeEstimate: "۹۰ روز از MVP تا عرضهٔ عمومی",
      assumptions: "فرض تقاضای بنیان‌گذاران فارسی‌زبان برای اعتبارسنجی ساختاریافته هنوز در مقیاس آزموده نشده",
      missingInfo: "نرخ ماندگاری ۹۰ روزه و کشش قیمت پلن حرفه‌ای",
      risks: "رقابت با ابزارهای عمومی مدیریت پروژه و تغییر قیمت سرویس‌های AI",
      nextResearchAction: "مصاحبه با ۱۰ بنیان‌گذار واقعی و اجرای بتای دعوت‌شده با ۲۰ کاربر",
      rationale:
        "امتیاز نمونه با موتور واقعی ۸ معیارهٔ FocusOS (نسخهٔ v2) محاسبه شده — نه عدد دستی.",
      source: "MANUAL",
    },
  });

  /* ── Project — the zero-to-hundred ladder ──────────────────────────── */
  const project = await db.project.create({
    data: {
      userId,
      ideaId: mainIdea.id,
      title: `${DEMO_PREFIX}FocusOS — از صفر تا صد`,
      description:
        "پروژهٔ نمونهٔ واقعی FocusOS: از ثبت ایده و اعتبارسنجی تا MVP، آزمون بازار، عرضهٔ عمومی و رشد.",
      role: "MAIN",
      status: "ACTIVE",
      continueCondition: "اگر ماهانه ۱۰۰ کاربر فعال واقعی بمانند، ادامه و رشد",
      reviseCondition: "اگر نرخ تبدیل ثبت‌نام به فعال زیر ۵٪ ماند، پیام ارزش را بازنویسی کن",
      stopCondition: "اگر ۹۰ روز پس از عرضه هیچ ماندگاری‌ای نبود، توقف صادقانه و مستندسازی",
      costCap: "حداکثر ۳۰۰ میلیون ریال (زیرساخت روی پلن رایگان)",
      targetMetric: "۱۰۰ کاربر فعال و ۱۰ پروژهٔ اعتبارسنجی‌شده در ۹۰ روز",
      reviewDeadline: fromNow(14 * DAY_MS),
      activatedAt: ago(90 * DAY_MS),
    },
  });

  const phase0 = await db.projectPhase.create({
    data: { userId, projectId: project.id, title: `${DEMO_PREFIX}صفر — ایده و اعتبارسنجی`, order: 0, status: "DONE" },
  });
  const phase1 = await db.projectPhase.create({
    data: { userId, projectId: project.id, title: `${DEMO_PREFIX}۱۰ — طراحی و MVP`, order: 1, status: "DONE" },
  });
  const phase2 = await db.projectPhase.create({
    data: { userId, projectId: project.id, title: `${DEMO_PREFIX}۵۰ — آزمون واقعی بازار`, order: 2, status: "DONE" },
  });
  const phase3 = await db.projectPhase.create({
    data: { userId, projectId: project.id, title: `${DEMO_PREFIX}۸۰ — عرضهٔ عمومی`, order: 3, status: "OPEN" },
  });
  await db.projectPhase.create({
    data: { userId, projectId: project.id, title: `${DEMO_PREFIX}۱۰۰ — رشد و پایداری`, order: 4, status: "OPEN" },
  });
  const milestone = await db.projectMilestone.create({
    data: {
      userId,
      projectId: project.id,
      title: `${DEMO_PREFIX}عرضهٔ نسخهٔ عمومی با تقویم جلالی`,
      description: "نسخه‌ای که همهٔ تاریخ‌ها شمسی است و «اقدام امروز» منابع واقعی می‌دهد.",
      dueDate: fromNow(7 * DAY_MS),
      status: "OPEN",
    },
  });
  await db.projectGoal.create({
    data: {
      userId,
      projectId: project.id,
      title: `${DEMO_PREFIX}انتخاب معماری Workers + Turso و انتشار نسخهٔ اول`,
      done: true,
    },
  });
  await db.projectGoal.create({
    data: {
      userId,
      projectId: project.id,
      title: `${DEMO_PREFIX}رسیدن به ۱۰۰ کاربر فعال`,
      targetDate: fromNow(30 * DAY_MS),
      done: false,
    },
  });

  /* ── Tasks — the real FocusOS story; one due within hours, one overdue ── */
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
    { title: `${DEMO_PREFIX}جمع‌آوری و اولویت‌بندی بازخورد اولین کاربران`, status: "IN_PROGRESS", dueDate: fromNow(2 * HOUR_MS), estimatedMinutes: 120, actualMinutes: 60, priority: "HIGH" },
    { title: `${DEMO_PREFIX}تحلیل قیمت‌گذاری پلن اشتراک حرفه‌ای`, status: "TODO", dueDate: ago(1 * DAY_MS), estimatedMinutes: 90, priority: "MEDIUM", notes: "موعد گذشته؛ در اولین بازنگری هفتگی تصمیم بگیر." },
    { title: `${DEMO_PREFIX}ساخت تقویم جلالی برای همهٔ فرم‌ها`, status: "IN_PROGRESS", estimatedMinutes: 240, actualMinutes: 120 },
    { title: `${DEMO_PREFIX}انتشار نسخهٔ v0.6.3 روی هر دو دامنه`, status: "DONE", completedAt: ago(2 * DAY_MS), estimatedMinutes: 60, actualMinutes: 75 },
    { title: `${DEMO_PREFIX}طراحی صفحهٔ قیمت‌گذاری`, status: "TODO", estimatedMinutes: 180, priority: "HIGH" },
    { title: `${DEMO_PREFIX}آزمون درگاه پرداخت اشتراک`, status: "BLOCKED", estimatedMinutes: 60, notes: "در انتظار تأیید پنل پرداخت نمونه." },
    { title: `${DEMO_PREFIX}کمپین معرفی در شبکه‌های اجتماعی`, status: "TODO", dueDate: fromNow(3 * DAY_MS), estimatedMinutes: 120 },
    { title: `${DEMO_PREFIX}به‌روزرسانی راهنمای صوتی با گویندهٔ فارسی`, status: "DONE", completedAt: ago(1 * DAY_MS), estimatedMinutes: 90, actualMinutes: 80 },
  ];
  for (const t of taskRows) {
    const created = await db.task.create({
      data: {
        userId,
        projectId: project.id,
        milestoneId: milestone.id,
        phaseId: t.status === "DONE" ? phase2.id : phase3.id,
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
    // Wave #80 — even the «نمونه» workspace obeys the ledger law: a BLOCKED
    // task carries its structured pause record (marked sample data via the
    // DEMO_PREFIX title it points to).
    if (t.status === "BLOCKED") {
      await db.pauseRecord.create({
        data: {
          userId,
          taskId: created.id,
          projectId: project.id,
          kind: "TASK_PAUSE",
          category: "RESOURCE_MISSING",
          reason: "در انتظار تأیید پنل پرداخت نمونه — دلیل ثبت‌شدهٔ توقف.",
          nextAction: "بعد از تأیید پنل، توقف را در دفتر توقف‌ها «از سر گرفته شد» کن.",
          pausedAt: ago(2 * DAY_MS),
        },
      });
    }
  }

  /* ── Risks ─────────────────────────────────────────────────────────── */
  const riskRows = [
    {
      title: `${DEMO_PREFIX}وابستگی به سرویس‌های بیرونی (دیتابیس/AI)`,
      probability: 3,
      impact: 4,
      status: "OPEN",
      mitigation: "پایش سلامت در هر موج و حفظ رفتار صادقانهٔ افت (DB_TIMEOUT) — هرگز با دادهٔ ساختگی پوشش داده نشود.",
    },
    {
      title: `${DEMO_PREFIX}هالوسینیشن AI در تحلیل ایده`,
      probability: 2,
      impact: 5,
      status: "OPEN",
      mitigation: "قرارداد صداقت: برچسب provenance روی هر فیلد و پاسخ «بی‌منبع» به‌جای پاسخ ساختگی.",
    },
    {
      title: `${DEMO_PREFIX}کندی جذب کاربر اولیه`,
      probability: 4,
      impact: 3,
      status: "MONITORING",
      mitigation: "کمپین‌های کوچک قابل‌اندازه‌گیری؛ کانال را با عدد نگه دار یا کنار بگذار.",
    },
  ];
  for (const r of riskRows) {
    await db.risk.create({
      data: { userId, projectId: project.id, title: r.title, probability: r.probability, impact: r.impact, status: r.status, mitigation: r.mitigation, contingency: "", description: "" },
    });
  }

  /* ── Evidence — real FocusOS artifacts ─────────────────────────────── */
  await db.evidence.create({
    data: {
      userId,
      projectId: project.id,
      type: "NOTE",
      title: `${DEMO_PREFIX}گزارش موج‌های ۵۴ تا ۶۳`,
      content:
        "درخواست‌های واقعی کاربر — پروفایل عمیق ایده، منوی حرفه‌ای بی‌طرف، صدای حرفه‌ای — در نسخه‌های v0.5 تا v0.6.3 پیاده شد؛ هر موج با تست کامل و شواهد انتشار ثبت شد.",
    },
  });
  await db.evidence.create({
    data: {
      userId,
      projectId: project.id,
      type: "LINK",
      title: `${DEMO_PREFIX}مخزن عمومی FocusOS`,
      url: "https://github.com/hamidkhobee1-crypto/focusos",
      content: "پیوند واقعی مخزن نمونهٔ ثبت شواهد با لینک است.",
    },
  });

  /* ── Decisions — real architecture & product calls ─────────────────── */
  await db.decision.create({
    data: {
      userId,
      projectId: project.id,
      kind: "GENERAL",
      title: `${DEMO_PREFIX}شروع با Cloudflare Workers + Turso به‌جای سرور سنتی`,
      reason: "هزینهٔ صفر زیرساخت و استقرار جهانی روی دو دامنه بدون نگهداری سرور.",
      evidence: "بیش از ۶۰ موج نشر بدون خرابی دیتابیس؛ پلن رایگان پایدار ماند.",
      rejectedOptions: "سرور مجازی VPS؛ معماری سرویس‌های خرد",
      expectedOutcome: "استقرار سریع با هزینهٔ صفر زیرساخت",
      actualOutcome: "۶۳ موج با CI سبز نشر شد و هزینهٔ زیرساخت صفر ماند.",
      status: "EVALUATED",
    },
  });
  await db.decision.create({
    data: {
      userId,
      projectId: project.id,
      kind: "GENERAL",
      title: `${DEMO_PREFIX}جلالی‌سازی کامل تاریخ‌ها در همهٔ بخش‌ها`,
      reason: "کاربر ایرانی باید تاریخ را شمسی ببیند و در همان تقویم وارد کند.",
      evidence: "درخواست صریح صاحب محصول در موج ۶۴.",
      expectedOutcome: "نمایش و ورود تاریخ کاملاً جلالی در همهٔ فرم‌ها و صفحات",
      rejectedOptions: "فقط نمایش شمسی با ورودی میلادی",
      status: "OPEN",
      evaluateAt: fromNow(7 * DAY_MS),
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
    { type: "EXPENSE", kind: "ACTUAL", amount: 8_000_000, category: "زیرساخت", description: `${DEMO_PREFIX}ثبت دامنهٔ اختصاصی`, occurredAt: ago(85 * DAY_MS) },
    { type: "EXPENSE", kind: "ACTUAL", amount: 15_000_000, category: "بازاریابی", description: `${DEMO_PREFIX}کمپین معرفی مرحلهٔ اول`, occurredAt: ago(40 * DAY_MS) },
    { type: "INCOME", kind: "ACTUAL", amount: 30_000_000, category: "فروش", description: `${DEMO_PREFIX}اولین اشتراک‌های حرفه‌ای`, occurredAt: ago(20 * DAY_MS) },
    { type: "EXPENSE", kind: "ESTIMATED", amount: 20_000_000, category: "بازاریابی", description: `${DEMO_PREFIX}کمپین مرحلهٔ دوم (برآورد)`, occurredAt: fromNow(10 * DAY_MS) },
    { type: "INCOME", kind: "ESTIMATED", amount: 60_000_000, category: "فروش", description: `${DEMO_PREFIX}اشتراک ماهانهٔ کاربران فعال (برآورد)`, occurredAt: fromNow(30 * DAY_MS) },
    { type: "INCOME", kind: "POTENTIAL", amount: 150_000_000, category: "فروش", description: `${DEMO_PREFIX}قرارداد تیمی سازمانی (بالقوه)`, occurredAt: fromNow(60 * DAY_MS) },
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
      title: `${DEMO_PREFIX}آزمون دو پیام صفحهٔ فرود`,
      hypothesis: "پیام «از ایده تا درآمد» بهتر از «ابزار مدیریت پروژه» تبدیل می‌کند.",
      method: "دو نسخهٔ hero با تقسیم ترافیک",
      metricTarget: "نرخ ثبت‌نام بالای ۳٪ در یک نسخه",
      result: "نسخهٔ «از ایده تا درآمد» نرخ ۴٫۱٪ — فرضیه تأیید شد.",
      costNotes: "بدون هزینهٔ پولی؛ فقط ترافیک ارگانیک",
      status: "DONE",
      startedAt: ago(30 * DAY_MS),
      endedAt: ago(16 * DAY_MS),
    },
  });
  await db.experiment.create({
    data: {
      userId,
      projectId: project.id,
      title: `${DEMO_PREFIX}بتای دعوت‌شده با ۲۰ کاربر واقعی`,
      hypothesis: "کاربران واقعی در هفتهٔ اول حداقل سه «اقدام امروز» ثبت می‌کنند.",
      method: "دعوت مستقیم + خواندن گزارش‌های واقعی محصول",
      metricTarget: "۶۰٪ کاربران بتا فعال در هفتهٔ اول",
      status: "RUNNING",
      startedAt: ago(5 * DAY_MS),
    },
  });

  /* ── Post-launch items (wave #65) — the zero-to-hundred story does not end
     at the build: the same «بعد از ساخت» sections the owner asked for, on the
     same demo project, with the DEMO_PREFIX marker and NO invented money —
     the real demo finance rows above are what the defense agenda shows. ── */
  const launchRows: Array<{ kind: string; stance: string; title: string; detail: string; action: string; sourceUrl?: string }> = [
    {
      kind: "DEFENSE",
      stance: "WHY_CONTINUE",
      title: `${DEMO_PREFIX}چرا ادامه می‌دهیم — شرط ادامهٔ ثبت‌شده در حال تحقق است`,
      detail: "پروژه فعال ماند و بازخورد واقعی اولین کاربران در حال جمع‌شدن است؛ ادامه با هدف «۱۰۰ کاربر فعال» معنا دارد.",
      action: "ماهانه با گزارش واقعی داشبورد بازبینی می‌شود؛ اگر شرط ادامه نقض شد، همین‌جا تصمیم ثبت می‌شود.",
    },
    {
      kind: "DEFENSE",
      stance: "WHY_STOP",
      title: `${DEMO_PREFIX}چرا ممکن است توقف منطقی باشد`,
      detail: "اگر ۹۰ روز پس از عرضه هیچ ماندگاری‌ای نبود، ادامه فقط هزینه است.",
      action: "شرط توقف در استراتژی خروج ثبت شده؛ هر بازنگری هفتگی با اعداد واقعی پاسخ می‌دهد — نه با احساس.",
    },
    {
      kind: "DEFENSE",
      stance: "QUESTION",
      title: `${DEMO_PREFIX}پرسش بحرانی دفاع — چرا کسی این را از ابزارهای عمومی بخرد؟`,
      detail: "سؤالی که در هر جلسه دفاعی پرسیده می‌شود.",
      action: "پاسخ: موتور امتیازدهی، تحقیق بازار از وب واقعی و تقویم جلالی — ترکیبی که ابزارهای عمومی ندارند؛ با دمو زنده نشان داده می‌شود.",
    },
    {
      kind: "CRITIQUE",
      stance: "WEAKNESS",
      title: `${DEMO_PREFIX}ضعف — صفحهٔ قیمت‌گذاری هنوز ساخته نشده`,
      detail: "بدون صفحهٔ قیمت‌گذاری، بازدیدکننده به اشتراک نمی‌رسد و درآمد فروش گره می‌خورد.",
      action: "«طراحی صفحهٔ قیمت‌گذاری» در وظایف پروژه ثبت شده؛ پس از انتشار، نرخ تبدیل با عدد سنجیده می‌شود.",
    },
    {
      kind: "CRITIQUE",
      stance: "STRENGTH",
      title: `${DEMO_PREFIX}قوت — هزینهٔ زیرساخت صفر ماند`,
      detail: "Cloudflare Workers + Turso روی پلن رایگان، بیش از ۶۰ موج نشر را تحمل کرد.",
      action: "پایش سلامت در هر موج ادامه می‌یابد؛ رفتار افت صادقانه مستند است.",
    },
    {
      kind: "MARKETING",
      stance: "",
      title: `${DEMO_PREFIX}کمپین معرفی مرحلهٔ دوم`,
      detail: "معرفی محصول با پیام «از ایده تا درآمد» که آزمون A/B آن تأیید شد.",
      action: "در دو کانال واقعی منتشر می‌شود؛ واکنش‌ها در بخش نقد ثبت و با عدد سنجیده می‌شود.",
    },
    {
      kind: "COMPETITOR",
      stance: "",
      title: `${DEMO_PREFIX}تمایز در برابر ValidatorAI و ابزارهای عمومی`,
      detail: "رقبا یا گزارش یک‌بارِه می‌دهند یا فقط وظیفه مدیریت می‌کنند؛ هیچ‌کدام موتور اجرا با تقویم جلالی ندارند.",
      action: "مزیت اصلی در پیام‌ها: «امتیاز شفاف تا اقدام روزانه» — مقایسهٔ صادقانه با لینک، بدون ادعای بی‌منبع.",
    },
    {
      kind: "IMPROVEMENT",
      stance: "",
      title: `${DEMO_PREFIX}بهبود — سرعت پاسخ در پنجره‌های کندی دیتابیس`,
      detail: "پنجره‌های موقت Turso گاهی ۵۰۳ صادقانه می‌دهند؛ تجربهٔ کاربر در همان پنجره‌ها باید شفاف بماند.",
      action: "پیام‌های فارسی شفاف و retry صادقانه حفظ می‌شود؛ مانیتور Sentinel هر موج بازبینی می‌کند.",
    },
    {
      kind: "ROADMAP",
      stance: "",
      title: `${DEMO_PREFIX}قدم بعدی — نسخهٔ موبایل آفلاین‌پذیر (FocusOS Lite)`,
      detail: "ایدهٔ دوم ثبت‌شده؛ PWA سبک برای ثبت ایده و اقدام روزانه بدون اینترنت.",
      action: "پس از پایدارشدن درآمد اشتراک، پروژهٔ جداگانه‌ای تعریف می‌شود — قانون تک‌پروژه‌ای حفظ می‌ماند.",
    },
  ];
  for (const l of launchRows) {
    await db.launchItem.create({
      data: {
        userId,
        projectId: project.id,
        kind: l.kind,
        stance: l.stance,
        title: l.title,
        detail: l.detail,
        action: l.action,
        sourceUrl: l.sourceUrl ?? null,
      },
    });
  }

  return {
    ideas: 2,
    ideasScored: 1,
    projects: 1,
    goals: 2,
    phases: 5,
    milestones: 1,
    tasks: taskRows.length,
    risks: riskRows.length,
    evidence: 2,
    decisions: 2,
    finance: financeRows.length,
    experiments: 2,
    launchItems: launchRows.length,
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
  // Wave #65 — post-launch items are marker-scoped too; deleting them before
  // the project row keeps the count honest even though the FK would cascade.
  const launchItems = await db.launchItem.deleteMany({ where: { userId, title: { startsWith: DEMO_PREFIX } } });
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
    launchItems: launchItems.count,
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
