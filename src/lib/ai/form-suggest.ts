/**
 * AI form-suggest engine (decision #40) — the professional «دریافت هوشمند»
 * button inside every creation form: وظیفهٔ جدید، ریسک جدید، مدرک جدید،
 * تصمیم جدید، تعریف آزمایش، استراتژی خروج (شرط ادامه/بازنگری/توقف) و
 * بازنگری هفتگی.
 *
 * Honesty contract (same DNA as insight/radar):
 * - The model only sees REAL recorded context (the user's own project/idea +
 *   whatever the user already typed). Nothing is invented about the market.
 * - Output is a draft suggestion: every field stays editable in the form and
 *   the UI labels it «پیشنهاد هوشمند — قابل ویرایش».
 * - This module is pure: per-kind Zod contracts + prompt builders. The route
 *   (/api/ai/form-suggest) gathers context, runs the shared model chain and
 *   degrades honestly.
 */

import { z } from "zod";
import { hardenSystemPrompt, sanitizeUntrustedText } from "@/lib/ai/guard";
import { stripForeignScript, type LlmMessage } from "@/lib/ai/helpers";

/** Every form kind that carries the «دریافت هوشمند» button. */
export const FORM_SUGGEST_KINDS = [
  "task",
  "risk",
  "evidence",
  "decision",
  "experiment",
  "exit-strategy",
  "weekly-review",
  "opportunity",
  // Wave 72 — «این دکمه در تمام بخش‌ها باید باشد»: the seven remaining
  // creation surfaces of the execution system, same honest DNA.
  "goal",
  "milestone",
  "deliverable",
  "phase",
  "pause-reason",
  "complete-reason",
  "finance-note",
  // Wave 78 — «در بخش تمرکز کلید هوشمند پر کردن هم داشته باشد»: the focus
  // session's end-form (result + notes) drafts from the REAL session facts.
  "focus-session",
  // Wave 84 — «دکمه دریافت هوشمند را در تمام قسمت ها باید اعمال کنید»: the
  // LAST uncovered creation surface — the «پروژه جدید» dialog itself — joins
  // the family. The draft (title + description) is grounded in the REAL
  // selected idea; the role and the idea link stay the user's own choice
  // (the gatekeeper rule is a deliberate decision, never a suggestion).
  "project",
] as const;

export type FormSuggestKind = (typeof FORM_SUGGEST_KINDS)[number];

export const FORM_SUGGEST_KIND_LABELS: Record<FormSuggestKind, string> = {
  task: "وظیفهٔ جدید",
  risk: "ریسک جدید",
  evidence: "مدرک جدید",
  decision: "تصمیم جدید",
  experiment: "تعریف آزمایش",
  "exit-strategy": "استراتژی خروج",
  "weekly-review": "بازنگری هفتگی",
  opportunity: "فرصت جدید",
  goal: "افزودن هدف",
  milestone: "Milestone جدید",
  deliverable: "تحویل‌دادنی جدید",
  phase: "فاز جدید",
  "pause-reason": "توقف پروژه",
  "complete-reason": "پایان ساخت پروژه",
  "finance-note": "ثبت تراکنش مالی",
  "focus-session": "پایان جلسهٔ تمرکز",
  project: "پروژهٔ جدید",
};

/* ------------------------------- contracts ------------------------------- */

export const taskSuggestSchema = z.object({
  title: z.string().min(2).max(160),
  priority: z.enum(["CRITICAL", "HIGH", "MEDIUM", "LOW"]),
  estimatedMinutes: z.number().int().min(5).max(1200),
  acceptanceCriteria: z.string().min(5).max(500),
});

export const riskSuggestSchema = z.object({
  title: z.string().min(2).max(200),
  description: z.string().max(2000).default(""),
  probability: z.number().int().min(1).max(5),
  impact: z.number().int().min(1).max(5),
  mitigation: z.string().min(5).max(2000),
  contingency: z.string().max(2000).default(""),
});

export const evidenceSuggestSchema = z.object({
  type: z.enum(["LINK", "NOTE", "REPORT", "IMAGE", "FILE", "TEST_RESULT", "RECEIPT"]),
  title: z.string().min(1).max(200),
  url: z.string().max(2048).default(""),
  content: z.string().min(10).max(4000),
});

export const decisionSuggestSchema = z.object({
  kind: z.enum(["GENERAL", "PROJECT_SWITCH", "RECOVERY", "EXIT", "STOP", "RESUME"]),
  title: z.string().min(2).max(200),
  reason: z.string().min(10).max(2000),
  evidence: z.string().max(2000).default(""),
  rejectedOptions: z.string().max(2000).default(""),
  expectedOutcome: z.string().min(10).max(2000),
});

export const experimentSuggestSchema = z.object({
  title: z.string().min(2).max(200),
  hypothesis: z.string().min(10).max(2000),
  method: z.string().min(10).max(2000),
  metricTarget: z.string().min(3).max(200),
  costNotes: z.string().max(500).default(""),
});

export const exitStrategySuggestSchema = z.object({
  continueCondition: z.string().min(10).max(1000),
  reviseCondition: z.string().min(10).max(1000),
  stopCondition: z.string().min(10).max(1000),
  targetMetric: z.string().max(200).default(""),
});

export const weeklyReviewSuggestSchema = z.object({
  builtWhat: z.string().min(10).max(2000),
  evidenceSummary: z.string().max(2000).default(""),
  hypothesesConfirmed: z.string().max(1000).default(""),
  hypothesesRejected: z.string().max(1000).default(""),
  blockers: z.string().max(1000).default(""),
  nextKeyAction: z.string().min(10).max(500),
});

/** Wave 67 — the «ثبت فرصت جدید» form carries the button too. */
export const opportunitySuggestSchema = z.object({
  title: z.string().min(2).max(160),
  description: z.string().max(1000).default(""),
  pros: z.array(z.string().min(2).max(120)).max(5).default([]),
  cons: z.array(z.string().min(2).max(120)).max(5).default([]),
  suggestedAction: z.string().max(300).default(""),
  notes: z.string().max(500).default(""),
});

/* ------------------- wave 72 — every remaining form ------------------- */

/** هدف پروژه — the inline «عنوان هدف جدید» input on the project page. */
export const goalSuggestSchema = z.object({
  title: z.string().min(2).max(200),
});

/** Milestone — title + description only; the date stays in the user's Jalali picker. */
export const milestoneSuggestSchema = z.object({
  title: z.string().min(2).max(200),
  description: z.string().max(2000).default(""),
});

/** تحویل‌دادنی — title + description only; task link stays user-picked. */
export const deliverableSuggestSchema = z.object({
  title: z.string().min(2).max(200),
  description: z.string().max(2000).default(""),
});

/** فاز — one title (the order stays the user's own ordering). */
export const phaseSuggestSchema = z.object({
  title: z.string().min(2).max(200),
});

/** توقف پروژه — the mandatory reason, drafted from the project's real state. */
export const pauseReasonSuggestSchema = z.object({
  reason: z.string().min(5).max(1000),
});

/** پایان ساخت — the mandatory EXIT reason (same envelope as projectCompleteSchema). */
export const completeReasonSuggestSchema = z.object({
  reason: z.string().min(5).max(1000),
});

/**
 * ثبت تراکنش مالی — classification + wording ONLY. The schema structurally
 * cannot carry an amount, a date or a status: money numbers and ledger facts
 * are the user's alone (honesty contract — the assistant never proposes a
 * figure it cannot know).
 */
export const financeNoteSuggestSchema = z.object({
  type: z.enum(["INCOME", "EXPENSE"]),
  kind: z.enum(["ACTUAL", "ESTIMATED", "POTENTIAL"]),
  category: z.string().max(60).default(""),
  description: z.string().max(2000).default(""),
});

/**
 * پایان جلسهٔ تمرکز (wave #78) — the focus page's own result + notes pair.
 * Same envelope as focusStopSchema (max 2000 both); the draft carries ONLY
 * the real session facts (task + durations) — outcomes stay the user's to
 * write, because the model cannot know what actually happened.
 */
export const focusSessionSuggestSchema = z.object({
  result: z.string().min(2).max(2000),
  notes: z.string().max(2000).default(""),
});

/**
 * پروژهٔ جدید (wave #84) — the create-project dialog's own draft. The schema
 * structurally cannot carry role/ideaId/exit-conditions: the role (MAIN vs
 * RESEARCH) and which idea becomes a project are the user's deliberate
 * choices (the gatekeeper counts MAIN projects), and the exit strategy has
 * its own dedicated «exit-strategy» smart fill. Title matches
 * projectCreateSchema's 120-char ceiling; the description stays a short
 * one-paragraph framing.
 */
export const projectSuggestSchema = z.object({
  title: z.string().min(2).max(120),
  description: z.string().max(1000).default(""),
});

export const FORM_SUGGEST_SCHEMAS: Record<FormSuggestKind, z.ZodType> = {
  task: taskSuggestSchema,
  risk: riskSuggestSchema,
  evidence: evidenceSuggestSchema,
  decision: decisionSuggestSchema,
  experiment: experimentSuggestSchema,
  "exit-strategy": exitStrategySuggestSchema,
  "weekly-review": weeklyReviewSuggestSchema,
  opportunity: opportunitySuggestSchema,
  goal: goalSuggestSchema,
  milestone: milestoneSuggestSchema,
  deliverable: deliverableSuggestSchema,
  phase: phaseSuggestSchema,
  "pause-reason": pauseReasonSuggestSchema,
  "complete-reason": completeReasonSuggestSchema,
  "finance-note": financeNoteSuggestSchema,
  "focus-session": focusSessionSuggestSchema,
  project: projectSuggestSchema,
};

/* ------------------------------ input context ----------------------------- */

export interface FormSuggestContext {
  /** Real project title (server-resolved from projectId or the active MAIN project). */
  projectTitle?: string;
  projectDescription?: string;
  projectRole?: string;
  /** Real lifecycle status of the resolved project (wave 72 — pause/complete grounding). */
  projectStatus?: string;
  /** Real counts of the resolved project's own tasks (wave 72). */
  taskStats?: { done: number; open: number };
  /** Real idea title linked to the project (server-resolved). */
  ideaTitle?: string;
  ideaProblem?: string;
  /** What the user already typed in the form (optional hint). */
  formHint?: string;
  /** Weekly-review: the week's real numbers (tasks done, focus minutes). */
  weekStats?: { doneTasks: number; focusMinutes: number };
  /** Focus-session (wave #78): the ACTIVE session's real facts only. */
  focusSession?: {
    taskTitle: string;
    plannedMinutes: number;
    elapsedMinutes: number;
  };
  /** Project draft (wave #84): the REAL selected idea's own framing. */
  ideaDescription?: string;
}

/** The JSON keys the model must fill per kind — echoed in the prompt. */
const KIND_CONTRACT: Record<FormSuggestKind, string> = {
  task: '{"title":"...","priority":"CRITICAL|HIGH|MEDIUM|LOW","estimatedMinutes":30,"acceptanceCriteria":"چه شرطی وظیفه را انجام‌شده می‌کند"}',
  risk: '{"title":"...","description":"...","probability":3,"impact":3,"mitigation":"...","contingency":"..."}',
  evidence: '{"type":"LINK|NOTE|REPORT|IMAGE|FILE|TEST_RESULT|RECEIPT","title":"...","url":"","content":"چه چیزی را اثبات می‌کند"}',
  decision: '{"kind":"GENERAL","title":"...","reason":"...","evidence":"...","rejectedOptions":"...","expectedOutcome":"..."}',
  experiment: '{"title":"...","hypothesis":"...","method":"...","metricTarget":"...","costNotes":"..."}',
  "exit-strategy": '{"continueCondition":"...","reviseCondition":"...","stopCondition":"...","targetMetric":"..."}',
  "weekly-review": '{"builtWhat":"...","evidenceSummary":"...","hypothesesConfirmed":"...","hypothesesRejected":"...","blockers":"...","nextKeyAction":"..."}',
  opportunity: '{"title":"...","description":"...","pros":["..."],"cons":["..."],"suggestedAction":"...","notes":"..."}',
  goal: '{"title":"هدف قابل اندازه‌گیری برای این پروژه"}',
  milestone: '{"title":"...","description":"چه چیزی در این نقطهٔ عطف بررسی می‌شود"}',
  deliverable: '{"title":"...","description":"چه خروجی ملموسی باید تحویل شود"}',
  phase: '{"title":"عنوان فاز بعدی"}',
  "pause-reason": '{"reason":"دلیل توقف بر پایهٔ وضعیت واقعی — قابل ویرایش"}',
  "complete-reason": '{"reason":"دلیل پایان ساخت بر پایهٔ وضعیت واقعی — قابل ویرایش"}',
  "finance-note": '{"type":"INCOME|EXPENSE","kind":"ACTUAL|ESTIMATED|POTENTIAL","category":"...","description":"..."}',
  "focus-session": '{"result":"چه کاری و چقدر — بدون ادعای نتیجهٔ رخ‌نداده","notes":"نکات واقعی حین کار"}',
  project: '{"title":"عنوان کوتاه پروژه","description":"توضیح یک‌بندی: چه ساخته می‌شود و برای چه کسی"}',
};

const KIND_GUIDE: Record<FormSuggestKind, string> = {
  task: "یک وظیفهٔ کوچکِ یک‌جلسه‌ای برای پیشبرد پروژهٔ زیر پیشنهاد بده؛ زمان تخمینی بین ۵ تا ۱۲۰ دقیقه واقع‌بینانه.",
  risk: "مهم‌ترین ریسک واقع‌بینانهٔ پروژهٔ زیر را پیشنهاد بده؛ احتمال و اثر عدد ۱ تا ۵، کاهش و اقدام اضطراری مشخص.",
  evidence: "یک مدرکِ قابل‌تهیه در همین هفته که پیشرفت یا فرض کلیدی پروژهٔ زیر را اثبات کند پیشنهاد بده؛ محتوا بنویس دقیقاً چه چیزی را اثبات می‌کند.",
  decision: "یک تصمیمِ لازم و همین‌هفته‌لازم برای پروژهٔ زیر پیشنهاد بده؛ دلیل، گزینه‌های ردشده و نتیجهٔ مورد انتظار روشن.",
  experiment: "کوچک‌ترین آزمایشِ واقعی برای اعتبارسنجی فرض کلیدی پروژهٔ زیر پیشنهاد بده؛ فرضیه، روش اجرا و معیار موفقیت عددی و قابل‌سنجش.",
  "exit-strategy": "سه شرط استراتژی خروج پروژهٔ زیر را پیشنهاد بده: چه زمانی ادامه دهم، چه زمانی مسیر را بازنگری کنم، چه زمانی متوقف کنم — هر شرط قابل‌اندازه‌گیری و صادقانه.",
  "weekly-review": "پیش‌نویس بازنگری هفتگی بر پایهٔ اعداد واقعی هفتهٔ زیر پیشنهاد بده؛ چه ساخته شد، کدام فرض‌ها تأیید/رد شد، موانع و اقدام کلیدی هفتهٔ بعد.",
  opportunity: "یک فرصت واقع‌بینانهٔ مرتبط با ایده/پروژهٔ زیر پیشنهاد بده (کانال فروش، بازار، همکاری یا راه توزیع)؛ توضیح کوتاه، حداکثر سه امتیاز و سه محدودیت، و یک اقدام مشخصِ همین‌هفته‌قابل‌انجام برای سنجشش.",
  goal: "یک هدف کوچک و قابل اندازه‌گیری برای پیشبرد پروژهٔ زیر پیشنهاد بده؛ عنوان کوتاه و عینی، نه آرزوی بزرگ.",
  milestone: "یک نقطهٔ عطف واقع‌بینانهٔ پروژهٔ زیر را پیشنهاد بده؛ توضیح بنویس دقیقاً چه چیزی در آن بررسی می‌شود.",
  deliverable: "یک خروجی ملموس که پایان‌بخش این پروژه است پیشنهاد بده؛ توضیح بنویس چه چیزی تحویل می‌شود.",
  phase: "عنوان فاز منطقی بعدی پروژهٔ زیر را پیشنهاد بده؛ کوتاه و عینی.",
  "pause-reason": "یک پیش‌نویس دلیل توقف بر پایهٔ فقط داده‌های واقعی زیر پیشنهاد بده (وضعیت پروژه، تعداد وظایف انجام‌شده و باز)؛ هیچ دلیل احتمالی یا عذری از خودت نساز و چیزهایی که در داده نیست را ذکر نکن.",
  "complete-reason": "یک پیش‌نویس دلیل پایان ساخت بر پایهٔ فقط داده‌های واقعی زیر پیشنهاد بده (وضعیت پروژه، تعداد وظایف انجام‌شده و باز)؛ هیچ ادعایی دربارهٔ آمادگی بازار یا فروش نساز و چیزهایی که در داده نیست را ذکر نکن.",
  "finance-note": "فقط دسته‌بندی و wording تراکنش را پیشنهاد بده: نوع (درآمد/هزینه)، نوع رقم (واقعی/برآوردی/بالقوه)، دسته و شرح کوتاه بر پایهٔ پروژهٔ زیر. هرگز هیچ مبلغ یا تاریخی پیشنهاد نکن — مبلغ و تاریخ فقط با کاربر است.",
  "focus-session": "یک پیش‌نویس صادقانه برای پایان جلسهٔ تمرکز زیر بنویس: فقط بگو روی کدام وظیفه و چقدر زمان واقعی گذاشته شده؛ هیچ نتیجه، موفقیت یا مانعی که در داده نیست را ادعا نکن — نتیجهٔ واقعی را خود کاربر می‌نویسد؛ یادداشت‌ها هم فقط از داده‌های واقعی بیاید.",
  project: "بر پایهٔ ایدهٔ واقعی زیر، عنوان کوتاه (حداکثر ۱۲۰ نویسه) و یک توضیح یک‌بندی برای ساخت پروژه پیشنهاد بده؛ عنوان فقط کپی عنوان ایده نباشد — وجه اجرایی/محصولی ایده را برجسته کن. نقش پروژه (اصلی/تحقیقاتی)، انتخاب ایده و استراتژی خروج با خود کاربر می‌مانند و در خروجی تو نمی‌آیند.",
};

function sanitizeCtx(value: string | undefined, maxLen: number): string {
  const v = (value ?? "").trim();
  return v ? sanitizeUntrustedText(v, maxLen).text : "";
}

/** Build the two-message prompt (system + user/data) for one form kind. */
export function buildFormSuggestMessages(
  kind: FormSuggestKind,
  ctx: FormSuggestContext
): LlmMessage[] {
  const label = FORM_SUGGEST_KIND_LABELS[kind];
  const system = `تو دستیار پرکردن فرم FocusOS هستی؛ برای «${label}» فقط یک پیشنهادِ مشخص و قابل‌اجرا می‌سازی.

قواعد:
- خروجی فقط JSON معتبر، بدون \`\`\` و بدون متن اضافه، دقیقاً این ساختار:
${KIND_CONTRACT[kind]}
- فقط به داده‌های واقعی ارائه‌شده تکیه کن؛ هیچ آمار، نام بازار یا ادعایی از خودت نساز.
- پیشنهاد باید کوچک، همین‌هفته‌قابل‌انجام و متناسب با خود پروژه باشد؛ جمله‌ها کوتاه و فارسی.
- ${KIND_GUIDE[kind]}
- پیشنهاد تو مشورتی است و فیلدها در فرم قابل ویرایش می‌مانند.`;

  const dataLines = [
    ctx.projectTitle ? `پروژه: ${sanitizeCtx(ctx.projectTitle, 200)}` : "",
    ctx.projectRole ? `نقش پروژه: ${ctx.projectRole === "MAIN" ? "اصلی" : "تحقیقاتی"}` : "",
    ctx.projectStatus ? `وضعیت پروژه: ${sanitizeCtx(ctx.projectStatus, 40)}` : "",
    ctx.taskStats
      ? `وظایف واقعی این پروژه: ${ctx.taskStats.done} انجام‌شده، ${ctx.taskStats.open} باز`
      : "",
    ctx.projectDescription ? `توصیف پروژه: ${sanitizeCtx(ctx.projectDescription, 800)}` : "",
    ctx.ideaTitle ? `ایدهٔ مرتبط: ${sanitizeCtx(ctx.ideaTitle, 200)}` : "",
    ctx.ideaProblem ? `مسئلهٔ ایده: ${sanitizeCtx(ctx.ideaProblem, 500)}` : "",
    ctx.ideaDescription ? `توصیف ایده: ${sanitizeCtx(ctx.ideaDescription, 800)}` : "",
    ctx.weekStats
      ? `اعداد واقعی هفته: ${ctx.weekStats.doneTasks} وظیفه انجام‌شده، ${ctx.weekStats.focusMinutes} دقیقه تمرکز ثبت‌شده`
      : "",
    ctx.focusSession
      ? `جلسهٔ تمرکز فعال: وظیفهٔ «${sanitizeCtx(ctx.focusSession.taskTitle, 200)}» — ${ctx.focusSession.elapsedMinutes} دقیقه گذشته از ${ctx.focusSession.plannedMinutes} دقیقهٔ برنامه`
      : "",
    ctx.formHint ? `متن نوشته‌شدهٔ کاربر در فرم: ${sanitizeCtx(ctx.formHint, 300)}` : "",
  ]
    .filter(Boolean)
    .join("\n");

  return [
    { role: "system", content: hardenSystemPrompt(system) },
    {
      role: "user",
      content: `دادهٔ واقعی:\n${dataLines || "(هیچ داده‌ای ثبت نشده)"}\nپیشنهاد را در JSON بده.`,
    },
  ];
}

/** Decision #31 hygiene — strip stray foreign glyphs from every string. */
export function sanitizeFormSuggestOutput(kind: FormSuggestKind, raw: Record<string, unknown>): Record<string, unknown> {
  const out = { ...raw };
  for (const [key, value] of Object.entries(out)) {
    if (typeof value === "string") {
      out[key] = stripForeignScript(value);
    }
  }
  void kind;
  return out;
}
