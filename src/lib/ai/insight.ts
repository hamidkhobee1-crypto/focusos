/**
 * AI section insights (decision #26) — the «دستیار هوشمند» entry point that
 * exists in EVERY dashboard section (experiments, focus, finance, risks,
 * evidence, decisions, reports, weekly review, profile, settings).
 *
 * This module is pure: the section registry, the Zod contract, the prompt
 * builders and the per-section data formatters. The route
 * (/api/ai/insight) gathers the user's OWN recorded data and the shared
 * client component (ai-insight-button.tsx) renders the result.
 *
 * Honesty rules carried over from the other AI surfaces: the model only ever
 * sees real recorded data, must never invent numbers, and the analysis is
 * advisory — never market evidence.
 */

import { z } from "zod";
import { hardenSystemPrompt, sanitizeUntrustedText } from "@/lib/ai/guard";
import { stripForeignScript, type LlmMessage } from "@/lib/ai/helpers";

/** Every section that carries the AI icon — one entry per dashboard page. */
export const INSIGHT_SECTIONS = {
  experiments: "اعتبارسنجی بازار",
  focus: "تمرکز",
  finance: "مالی",
  risks: "ریسک‌ها",
  evidence: "مرکز اسناد و شواهد",
  decisions: "تاریخچه تصمیم‌ها",
  reports: "گزارش‌ها",
  "weekly-review": "بازنگری هفتگی",
  profile: "پروفایل عملیاتی",
  settings: "تنظیمات",
} as const;

export type InsightSection = keyof typeof INSIGHT_SECTIONS;

export const INSIGHT_SECTION_KEYS = Object.keys(INSIGHT_SECTIONS) as InsightSection[];

export const insightSectionSchema = z.enum(
  INSIGHT_SECTION_KEYS as [InsightSection, ...InsightSection[]]
);

export const insightSchema = z.object({
  summary: z.string().min(20).max(1200),
  points: z.array(z.string().min(5).max(300)).min(2).max(5),
  actions: z.array(z.string().min(5).max(200)).min(1).max(4),
});

export type Insight = z.infer<typeof insightSchema>;

/**
 * Decision #31 — post-parse script hygiene. The served model may leak a stray
 * foreign glyph into Persian prose (observed live: «缺 فعالیت»); CJK/kana/
 * hangul glyphs are stripped from every rendered string after validation
 * (so the schema min-lengths still gate the raw model output).
 */
export function sanitizeInsightOutput(insight: Insight): Insight {
  return {
    summary: stripForeignScript(insight.summary),
    points: insight.points.map((p) => stripForeignScript(p)),
    actions: insight.actions.map((a) => stripForeignScript(a)),
  };
}

const INSIGHT_SYSTEM = `تو تحلیلگر عملیاتی FocusOS هستی. با داده‌های واقعیِ ثبت‌شدهٔ کاربر در بخش «{section}» یک تحلیل کوتاه، صادقانه و کاربردی می‌دهی.

قواعد:
- خروجی فقط JSON معتبر، بدون \`\`\` و بدون متن اضافه، دقیقاً این ساختار:
{"summary":"...","points":["..."],"actions":["..."]}
- summary: دو تا چهار جمله فارسی که وضعیت فعلی را صادقانه توصیف می‌کند؛ اگر داده کم یا خالی است، صریح بگو داده کافی نیست و تحلیل حدسی نساز.
- points: ۲ تا ۵ مشاهدهٔ مشخص و مستقیم بر پایهٔ داده‌ها؛ اعداد را همان‌طور که در داده‌ها هست بگو و هیچ عددی از خودت نساز.
- actions: ۱ تا ۴ اقدام کوچک، مشخص و همین‌هفته‌قابل‌انجام (هر کدام با فعل شروع شود).
- فقط به داده‌های ارائه‌شده تکیه کن؛ هیچ داده‌ای از خودت اضافه نکن.
- تحلیل تو مشورتی است و هرگز مدرک بازار یا شواهد اعتبارسنجی محسوب نمی‌شود.`;

/** Build the two-message prompt for one section (system + user/data). */
export function buildInsightMessages(
  section: InsightSection,
  dataLines: string[]
): LlmMessage[] {
  const title = INSIGHT_SECTIONS[section];
  const safeLines = dataLines
    .map((line) => sanitizeUntrustedText(line, 300).text)
    .filter(Boolean);
  const dataBlock = safeLines.length > 0 ? safeLines.join("\n") : "داده‌ای ثبت نشده است.";
  return [
    { role: "system", content: hardenSystemPrompt(INSIGHT_SYSTEM.replace("{section}", title)) },
    {
      role: "user",
      content: `بخش: ${title}\nداده‌های ثبت‌شدهٔ کاربر:\n${dataBlock}\nتحلیل را در JSON بده.`,
    },
  ];
}

/* ------------------------------ Persian labels ------------------------------ */

const EXPERIMENT_STATUS: Record<string, string> = {
  PLANNED: "برنامه‌ریزی‌شده",
  RUNNING: "در جریان",
  DONE: "انجام‌شده",
  CANCELLED: "لغوشده",
};

const EXPERIMENT_RESULT: Record<string, string> = {
  CONFIRMED: "تأیید شد",
  REJECTED: "رد شد",
  UNDETERMINED: "نامشخص",
};

const RISK_STATUS: Record<string, string> = {
  OPEN: "باز",
  MONITORING: "در حال پایش",
  MITIGATED: "کاهش‌یافته",
  CLOSED: "بسته",
};

const FINANCE_TYPE: Record<string, string> = { INCOME: "درآمد", EXPENSE: "هزینه" };
const FINANCE_KIND: Record<string, string> = {
  ACTUAL: "واقعی",
  ESTIMATED: "تخمینی",
  POTENTIAL: "بالقوه",
};
const FINANCE_STATUS: Record<string, string> = { COMPLETED: "تکمیل‌شده", PENDING: "در انتظار" };

const DECISION_STATUS: Record<string, string> = { OPEN: "باز", EVALUATED: "ارزیابی‌شده" };

const label = (map: Record<string, string>, key: string): string => map[key] ?? key;

/* --------------------------- per-section formatters --------------------------- */
/* Each formatter receives rows the ROUTE fetched from the user's own data and
 * turns them into compact Persian data lines for the prompt. All pure. */

export interface InsightExperimentRow {
  title: string;
  status: string;
  result: string;
}

export function formatExperimentsInsightData(
  rows: InsightExperimentRow[],
  total: number
): string[] {
  const lines = [`تعداد کل آزمایش‌های اعتبارسنجی: ${total}`];
  for (const r of rows) {
    const result = r.result ? ` — نتیجه: ${label(EXPERIMENT_RESULT, r.result)}` : "";
    lines.push(`آزمایش «${r.title}» — وضعیت: ${label(EXPERIMENT_STATUS, r.status)}${result}`);
  }
  return lines;
}

export interface InsightFocusRow {
  taskTitle: string;
  status: string;
  plannedMinutes: number;
}

export function formatFocusInsightData(
  rows: InsightFocusRow[],
  totals: { sessions: number; minutes: number; completed: number; abandoned: number; windowDays: number }
): string[] {
  const lines = [
    `در ${totals.windowDays} روز گذشته: ${totals.sessions} جلسه تمرکز با مجموع ${totals.minutes} دقیقه (${totals.completed} تکمیل‌شده، ${totals.abandoned} رهاشده).`,
  ];
  for (const r of rows) {
    lines.push(
      `جلسه روی «${r.taskTitle}» — ${r.plannedMinutes} دقیقه — وضعیت: ${r.status === "COMPLETED" ? "تکمیل‌شده" : r.status === "ABANDONED" ? "رهاشده" : r.status}`
    );
  }
  return lines;
}

export interface InsightFinanceRow {
  type: string;
  kind: string;
  status: string;
  amount: number;
  currency: string;
  category: string;
  description: string;
}

export function formatFinanceInsightData(
  rows: InsightFinanceRow[],
  totals: { income: number; expense: number; currency: string }
): string[] {
  const lines = [
    `جمع درآمد واقعی ثبت‌شده: ${totals.income} ${totals.currency} — جمع هزینه واقعی ثبت‌شده: ${totals.expense} ${totals.currency}`,
  ];
  for (const r of rows) {
    const desc = r.description ? ` — ${r.description}` : "";
    lines.push(
      `تراکنش: ${label(FINANCE_TYPE, r.type)} ${r.amount} ${r.currency} — نوع: ${label(FINANCE_KIND, r.kind)} — وضعیت: ${label(FINANCE_STATUS, r.status)}${r.category ? ` — دسته: ${r.category}` : ""}${desc}`
    );
  }
  return lines;
}

export interface InsightRiskRow {
  title: string;
  probability: number;
  impact: number;
  status: string;
}

export function formatRisksInsightData(rows: InsightRiskRow[], total: number): string[] {
  const lines = [`تعداد کل ریسک‌های ثبت‌شده: ${total}`];
  for (const r of rows) {
    lines.push(
      `ریسک «${r.title}» — احتمال ${r.probability}/5، اثر ${r.impact}/5 — وضعیت: ${label(RISK_STATUS, r.status)}`
    );
  }
  return lines;
}

export interface InsightEvidenceRow {
  title: string;
  type: string;
}

export function formatEvidenceInsightData(rows: InsightEvidenceRow[], total: number): string[] {
  const lines = [`تعداد کل سندها و شواهد: ${total}`];
  for (const r of rows) {
    lines.push(`سند «${r.title}» — نوع: ${r.type}`);
  }
  return lines;
}

export interface InsightDecisionRow {
  title: string;
  kind: string;
  status: string;
  hasActualOutcome: boolean;
}

export function formatDecisionsInsightData(rows: InsightDecisionRow[], total: number, open: number): string[] {
  const lines = [
    `تعداد کل تصمیم‌ها: ${total} — از این جهت ${open} تصمیم هنوز باز است و باید ارزیابی شود.`,
  ];
  for (const r of rows) {
    lines.push(
      `تصمیم «${r.title}» — نوع: ${r.kind} — وضعیت: ${label(DECISION_STATUS, r.status)}${r.hasActualOutcome ? "" : " — نتیجه واقعی ثبت نشده"}`
    );
  }
  return lines;
}

/** Reports = a cross-section aggregate of the user's own activity. */
export function formatReportsInsightData(aggregate: {
  tasksDoneLast7Days: number;
  focusMinutesLast7Days: number;
  evidenceCount: number;
  experimentsDone: number;
  experimentsRunning: number;
  openRisks: number;
  openDecisions: number;
  weeklyReviews: number;
}): string[] {
  return [
    `وظایف تکمیل‌شده در ۷ روز گذشته: ${aggregate.tasksDoneLast7Days}`,
    `دقیقه‌های ثبت‌شده تمرکز در ۷ روز گذشته: ${aggregate.focusMinutesLast7Days}`,
    `تعداد شواهد: ${aggregate.evidenceCount} — آزمایش‌های انجام‌شده: ${aggregate.experimentsDone} — آزمایش‌های در جریان: ${aggregate.experimentsRunning}`,
    `ریسک‌های باز: ${aggregate.openRisks} — تصمیم‌های باز: ${aggregate.openDecisions} — مرورهای هفتگی ثبت‌شده: ${aggregate.weeklyReviews}`,
  ];
}

export interface InsightWeeklyReviewRow {
  weekStart: string;
  builtWhat: string;
  hypothesesConfirmed: string;
  hypothesesRejected: string;
  timeSpentMinutes: number;
  blockers: string;
  nextKeyAction: string;
}

export function formatWeeklyReviewInsightData(
  rows: InsightWeeklyReviewRow[],
  total: number
): string[] {
  const lines = [`تعداد کل مرورهای هفتگی: ${total}`];
  for (const r of rows) {
    lines.push(
      `مرور هفتهٔ ${r.weekStart} — ${r.timeSpentMinutes} دقیقه کار${r.builtWhat ? ` — ساخته‌شده: ${r.builtWhat}` : ""}${r.hypothesesConfirmed ? ` — فرضیه‌های تأییدشده: ${r.hypothesesConfirmed}` : ""}${r.hypothesesRejected ? ` — فرضیه‌های ردشده: ${r.hypothesesRejected}` : ""}${r.blockers ? ` — موانع: ${r.blockers}` : ""}${r.nextKeyAction ? ` — اقدام کلیدی بعدی: ${r.nextKeyAction}` : ""}`
    );
  }
  return lines;
}

export interface InsightProfileData {
  skills: string;
  weeklyFreeHours: number;
  budgetCap: number;
  devices: string;
  experienceLevel: string;
  automationLevel: string;
  constraints: string;
  shortTermGoals: string;
  longTermGoals: string;
  profileCompleted: boolean;
}

const PROFILE_LEVEL: Record<string, string> = {
  BEGINNER: "مبتدی",
  INTERMEDIATE: "متوسط",
  EXPERIENCED: "باتجربه",
  EXPERT: "متخصص",
  UNKNOWN: "ثبت‌نشده",
  LOW: "کم",
  MEDIUM: "متوسط",
  HIGH: "زیاد",
};

const orUnknown = (value: string): string => (value.trim() ? value.trim() : "ثبت‌نشده");

export function formatProfileInsightData(data: InsightProfileData): string[] {
  const skills = (() => {
    try {
      const parsed: unknown = JSON.parse(data.skills);
      return Array.isArray(parsed) && parsed.length > 0
        ? parsed.filter((s): s is string => typeof s === "string").join("، ")
        : "";
    } catch {
      return "";
    }
  })();
  return [
    `سطح تجربه: ${label(PROFILE_LEVEL, data.experienceLevel)} — سطح خودکارسازی مطلوب: ${label(PROFILE_LEVEL, data.automationLevel)}`,
    `ساعات آزاد هفتگی: ${data.weeklyFreeHours > 0 ? `${data.weeklyFreeHours} ساعت` : "ثبت‌نشده"} — سقف بودجه: ${data.budgetCap > 0 ? `${data.budgetCap} (واحد جزئی ارقام)` : "ثبت‌نشده"}`,
    `مهارت‌ها: ${orUnknown(skills)} — دستگاه‌ها: ${orUnknown(data.devices)}`,
    `محدودیت‌ها: ${orUnknown(data.constraints)} — هدف کوتاه‌مدت: ${orUnknown(data.shortTermGoals)} — هدف بلندمدت: ${orUnknown(data.longTermGoals)}`,
    `پروفایل عملیاتی ${data.profileCompleted ? "تکمیل شده است" : "هنوز کامل نشده است"}.`,
  ];
}

export interface InsightSettingsData {
  theme: string;
  timezone: string;
  dailyCapacityMinutes: number;
  currency: string;
  weeklyFreeHours: number;
  recentAuditActions: string[];
  backupCount: number;
  integrationStatus: string;
}

export function formatSettingsInsightData(data: InsightSettingsData): string[] {
  const lines = [
    `تم: ${data.theme} — منطقه زمانی: ${data.timezone} — ظرفیت روزانه: ${data.dailyCapacityMinutes} دقیقه — ارز: ${data.currency}`,
    `ساعات آزاد هفتگی ثبت‌شده: ${data.weeklyFreeHours > 0 ? `${data.weeklyFreeHours} ساعت` : "ثبت‌نشده"}`,
    `وضعیت اتصال یکپارچه‌سازی: ${data.integrationStatus} — تعداد پشتیبان‌های گرفته‌شده: ${data.backupCount}`,
  ];
  if (data.recentAuditActions.length > 0) {
    lines.push(`۸ کنش اخیر در تاریخچه: ${data.recentAuditActions.join("، ")}`);
  } else {
    lines.push("هنوز هیچ کنشی در تاریخچه ثبت نشده است.");
  }
  return lines;
}
