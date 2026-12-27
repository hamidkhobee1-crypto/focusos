/**
 * Zod validation schemas — the single source of truth for API input contracts.
 * Stored JSON fields (tags, researchLinks) are validated here and stringified
 * before persistence.
 */

import { z } from "zod";
import { fieldFlagSchema, type FieldFlag } from "@/lib/provenance";
// P1-W2 (0.31.0) — the §7.4 acquisition-plan schema lives with the engine
// (no import cycle: acquisition.ts imports zod only).
import { acquisitionPlanSchema } from "@/modules/opportunities/acquisition";

// ---------- shared primitives ----------
export const idString = z.string().min(1).max(64);
export const isoDate = z
  .string()
  .refine((v) => !Number.isNaN(Date.parse(v)), { message: "تاریخ نامعتبر است" })
  .nullable()
  .optional();
export const dayString = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "تاریخ باید به شکل YYYY-MM-DD باشد");
export const researchLink = z.object({
  title: z.string().max(200).default(""),
  url: z.string().max(2048),
});

// Wave 57 — the deep idea profile: structured monetization paths, features
// and competitor analysis. Each entry is one small honest claim (a row, not
// an essay) and arrays are capped so one form cannot become noise.
export const revenuePathSchema = z.object({
  model: z.string().trim().min(1, "نام راه درآمد الزامی است").max(120),
  pricing: z.string().trim().max(200).default(""),
  notes: z.string().trim().max(600).default(""),
});
export const ideaFeatureSchema = z.object({
  title: z.string().trim().min(1, "عنوان امکان الزامی است").max(120),
  detail: z.string().trim().max(600).default(""),
});
export const ideaCompetitorSchema = z.object({
  name: z.string().trim().min(1, "نام رقیب الزامی است").max(120),
  // Source URL: a non-empty url backs RESEARCHED provenance; empty stays
  // unverified. Never auto-filled by the AI unless it is truly certain.
  url: z.string().trim().max(500).default(""),
  capabilities: z.string().trim().max(600).default(""),
  pros: z.string().trim().max(600).default(""),
  cons: z.string().trim().max(600).default(""),
});

// Wave 67 — the registration profile goes comprehensive: idea-level
// strengths/weaknesses (each drawback carries its own fix path —
// «در ایدهٔ جدید تقویت گردد»), the probable production-entry structure and
// the probable advertising / customer-acquisition ways. Same honesty shape:
// one small claim per row, arrays capped at 8, empty = honestly empty.
export const ideaStrengthSchema = z.object({
  point: z.string().trim().min(1, "مزیت الزامی است").max(120),
  why: z.string().trim().max(600).default(""),
});
export const ideaWeaknessSchema = z.object({
  point: z.string().trim().min(1, "عیب الزامی است").max(120),
  fix: z.string().trim().max(600).default(""),
});
export const ideaProductionStepSchema = z.object({
  stage: z.string().trim().min(1, "مرحلهٔ تولید الزامی است").max(120),
  detail: z.string().trim().max(600).default(""),
});
export const ideaAdvertisingChannelSchema = z.object({
  channel: z.string().trim().min(1, "کانال تبلیغ الزامی است").max(120),
  tactic: z.string().trim().max(600).default(""),
  notes: z.string().trim().max(600).default(""),
});
export const ideaAcquisitionChannelSchema = z.object({
  channel: z.string().trim().min(1, "راه مشتری‌گیری الزامی است").max(120),
  approach: z.string().trim().max(600).default(""),
  notes: z.string().trim().max(600).default(""),
});

// ---------- auth ----------
export const registerSchema = z.object({
  name: z.string().trim().min(1, "نام الزامی است").max(80),
  email: z.string().trim().toLowerCase().pipe(z.email("ایمیل نامعتبر است")),
  password: z
    .string()
    .min(10, "گذرواژه باید حداقل ۱۰ نویسه باشد")
    .max(200)
    .regex(/[A-Za-z\u0600-\u06FF]/, "گذرواژه باید حداقل یک حرف داشته باشد")
    .regex(/[0-9]/, "گذرواژه باید حداقل یک رقم داشته باشد"),
});

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email("ایمیل نامعتبر است")),
  password: z.string().min(1, "گذرواژه الزامی است").max(200),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(200),
  newPassword: registerSchema.shape.password,
});

// ---------- password recovery (wave 0.28.0) ----------
export const forgotSchema = z.discriminatedUnion("channel", [
  z.object({
    channel: z.literal("email"),
    email: z.string().trim().toLowerCase().pipe(z.email("ایمیل نامعتبر است")),
  }),
  z.object({
    channel: z.literal("code"),
    email: z.string().trim().toLowerCase().pipe(z.email("ایمیل نامعتبر است")),
    // The client normalizes (grouping dash, Persian/Arabic digits) before
    // send; the route normalizes AGAIN — the server never trusts the client.
    code: z.string().min(4, "کد بازیابی را وارد کنید").max(32),
  }),
]);

export const resetPasswordSchema = z.object({
  token: z.string().min(10, "توکن بازیابی الزامی است").max(200),
  password: registerSchema.shape.password,
});

export const recoveryRotateSchema = z.object({
  currentPassword: z.string().min(1, "گذرواژه فعلی الزامی است").max(200),
});

// ---------- ideas ----------
export const ideaStatus = z.enum(["BACKLOG", "ARCHIVED"]);

export const ideaCreateSchema = z.object({
  title: z.string().trim().min(2, "عنوان ایده الزامی است").max(120),
  description: z.string().max(5000).default(""),
  problem: z.string().max(2000).default(""),
  targetCustomer: z.string().max(1000).default(""),
  revenueModel: z.string().max(1000).default(""),
  capitalNotes: z.string().max(1000).default(""),
  difficultyNotes: z.string().max(1000).default(""),
  riskNotes: z.string().max(2000).default(""),
  category: z.string().max(60).default(""),
  tags: z.array(z.string().trim().max(40)).max(20).default([]),
  researchLinks: z.array(researchLink).max(20).default([]),
  // Wave 57 — the deep profile arrays (see revenuePathSchema above).
  revenuePaths: z.array(revenuePathSchema).max(8).default([]),
  features: z.array(ideaFeatureSchema).max(8).default([]),
  competitors: z.array(ideaCompetitorSchema).max(8).default([]),
  // Wave 67 — the comprehensive profile arrays (see the schemas above).
  strengths: z.array(ideaStrengthSchema).max(8).default([]),
  weaknesses: z.array(ideaWeaknessSchema).max(8).default([]),
  productionSteps: z.array(ideaProductionStepSchema).max(8).default([]),
  advertisingChannels: z.array(ideaAdvertisingChannelSchema).max(8).default([]),
  acquisitionChannels: z.array(ideaAcquisitionChannelSchema).max(8).default([]),
  // Provenance — AI extraction ≠ user confirmation. Fields listed here were
  // shown to the user and explicitly confirmed/edited after AI extraction.
  confirmedFields: z.array(z.string().trim().max(40)).max(30).default([]),
  // Explicit per-field provenance tags from the review UI (7-tag vocabulary:
  // EXTRACTED/RESEARCHED/INFERRED/ESTIMATED/USER_CONFIRMED/UNKNOWN/REJECTED).
  fieldFlags: z.record(z.string().max(40), fieldFlagSchema).default({}),
  intakeSource: z.enum(["MANUAL", "AI_INTAKE"]).default("MANUAL"),
});

export type IdeaFieldFlags = Record<string, FieldFlag>;

export const ideaUpdateSchema = ideaCreateSchema
  .partial()
  .omit({ intakeSource: true })
  .extend({
    status: ideaStatus.optional(),
    // confirmedFields must arrive together with fieldFlags on update —
    // an update without provenance intent keeps the existing ledger.
    confirmedFields: z.array(z.string().trim().max(40)).max(30).optional(),
  });

// ---------- weekly review (decision memory & learning) ----------
export const weeklyReviewSchema = z.object({
  weekStart: dayString,
  builtWhat: z.string().max(2000).default(""),
  evidenceSummary: z.string().max(2000).default(""),
  hypothesesConfirmed: z.string().max(1000).default(""),
  hypothesesRejected: z.string().max(1000).default(""),
  timeSpentMinutes: z.number().int().min(0).max(10080).default(0),
  costNotes: z.string().max(500).default(""),
  blockers: z.string().max(1000).default(""),
  nextKeyAction: z.string().max(500).default(""),
});
export type WeeklyReviewInput = z.infer<typeof weeklyReviewSchema>;

// ---------- scoring v2: 8 criteria ----------
const scoreInt = z.number().int().min(0).max(100);

/**
 * Accepts both the v2 keys and the legacy v1 keys (feasibility/capital/speed)
 * so old clients and old payloads keep working. Missing criteria are defaulted
 * to neutral 50 AND reported in unknownCriteria — never presented as a real
 * assessment. The server, not the client, decides the unknown list.
 */
const scoreCriteriaBaseObject = z.object({
  revenue: scoreInt,
  problemIntensity: scoreInt.optional(),
  technicalFeasibility: scoreInt.optional(),
  lowCapital: scoreInt.optional(),
  automation: scoreInt,
  customerReach: scoreInt,
  testSpeed: scoreInt.optional(),
  competitiveEdge: scoreInt.optional(),
  // legacy v1 aliases
  feasibility: scoreInt.optional(),
  capital: scoreInt.optional(),
  speed: scoreInt.optional(),
});

const normalizeCriteria = (v: z.infer<typeof scoreCriteriaBaseObject>) => {
  const unknownCriteria: string[] = [];
  const pick = (v2: number | undefined, legacy: number | undefined, key: string): number => {
    if (v2 !== undefined) return v2;
    if (legacy !== undefined) return legacy;
    unknownCriteria.push(key);
    return 50;
  };
  return {
    revenue: v.revenue,
    problemIntensity: pick(v.problemIntensity, undefined, "problemIntensity"),
    technicalFeasibility: pick(v.technicalFeasibility, v.feasibility, "technicalFeasibility"),
    lowCapital: pick(v.lowCapital, v.capital, "lowCapital"),
    automation: v.automation,
    customerReach: v.customerReach,
    testSpeed: pick(v.testSpeed, v.speed, "testSpeed"),
    competitiveEdge: pick(v.competitiveEdge, undefined, "competitiveEdge"),
    unknownCriteria,
  };
};

export const scoreCriteriaInputSchema = scoreCriteriaBaseObject.transform(normalizeCriteria);

export type ScoreCriteriaV2 = z.infer<typeof scoreCriteriaInputSchema>;

export const scoreCriteriaSchema = scoreCriteriaInputSchema.transform((v) => ({
  revenue: v.revenue,
  problemIntensity: v.problemIntensity,
  technicalFeasibility: v.technicalFeasibility,
  lowCapital: v.lowCapital,
  automation: v.automation,
  customerReach: v.customerReach,
  testSpeed: v.testSpeed,
  competitiveEdge: v.competitiveEdge,
}));

export const ideaScoreSchema = scoreCriteriaBaseObject
  .extend({
    strengths: z.string().max(2000).default(""),
    weaknesses: z.string().max(2000).default(""),
    costEstimate: z.string().max(500).default(""),
    timeEstimate: z.string().max(500).default(""),
    assumptions: z.string().max(2000).default(""),
    missingInfo: z.string().max(2000).default(""),
    risks: z.string().max(2000).default(""),
    nextResearchAction: z.string().max(1000).default(""),
    rationale: z.string().max(2000).default(""),
  })
  .transform((v) => ({
    ...normalizeCriteria(v),
    strengths: v.strengths,
    weaknesses: v.weaknesses,
    costEstimate: v.costEstimate,
    timeEstimate: v.timeEstimate,
    assumptions: v.assumptions,
    missingInfo: v.missingInfo,
    risks: v.risks,
    nextResearchAction: v.nextResearchAction,
    rationale: v.rationale,
  }));

// ---------- projects ----------
export const projectRole = z.enum(["MAIN", "RESEARCH"]);
export const projectStatus = z.enum([
  "IDEA",
  "RESEARCH",
  "PLANNED",
  "ACTIVE",
  "PAUSED",
  "BLOCKED",
  "COMPLETED",
  "CANCELLED",
  "ARCHIVED",
]);

export const projectCreateSchema = z.object({
  title: z.string().trim().min(2, "عنوان پروژه الزامی است").max(120),
  description: z.string().max(5000).default(""),
  role: projectRole.default("MAIN"),
  ideaId: idString.optional(),
  continueCondition: z.string().max(1000).default(""),
  reviseCondition: z.string().max(1000).default(""),
  stopCondition: z.string().max(1000).default(""),
  costCap: z.string().max(500).default(""),
  targetMetric: z.string().max(500).default(""),
  reviewDeadline: isoDate,
});

export const projectUpdateSchema = z.object({
  title: z.string().trim().min(2).max(120).optional(),
  description: z.string().max(5000).optional(),
  status: projectStatus.optional(),
  pauseReason: z.string().max(1000).optional(),
  continueCondition: z.string().max(1000).optional(),
  reviseCondition: z.string().max(1000).optional(),
  stopCondition: z.string().max(1000).optional(),
  costCap: z.string().max(500).optional(),
  targetMetric: z.string().max(500).optional(),
  reviewDeadline: isoDate,
});

export const projectActivateSchema = z.object({
  confirmSwitch: z.boolean().default(false),
});

export const goalSchema = z.object({
  title: z.string().trim().min(2).max(200),
  description: z.string().max(2000).default(""),
  targetDate: isoDate,
  done: z.boolean().optional(),
});

export const milestoneSchema = z.object({
  title: z.string().trim().min(2).max(200),
  description: z.string().max(2000).default(""),
  dueDate: isoDate,
  status: z.enum(["OPEN", "DONE"]).optional(),
});

export const phaseSchema = z.object({
  title: z.string().trim().min(2).max(200),
  order: z.number().int().min(0).max(999).default(0),
  status: z.enum(["OPEN", "DONE"]).optional(),
});

export const deliverableSchema = z.object({
  title: z.string().trim().min(2).max(200),
  description: z.string().max(2000).default(""),
  taskId: idString.optional(),
  status: z.enum(["PENDING", "DELIVERED"]).optional(),
});

// ---------- post-launch (wave #65 «بعد از ساخت») ----------
// The execution system does not end when the build ends: income & sales,
// marketing, critique & the defense-meeting structure, the continue/stop
// question, defect-fixing & efficiency and the honest competitive strategy —
// all small recorded items on the same single project.
export const launchItemKind = z.enum([
  "SALES",
  "MARKETING",
  "ROADMAP",
  "CRITIQUE",
  "DEFENSE",
  "IMPROVEMENT",
  "COMPETITOR",
]);

// stance is kind-specific: CRITIQUE uses the SWOT quadrants, DEFENSE uses the
// continue/stop/question triple. Any other kind keeps it empty — a mixed
// stance would blur «چرا ادامه» / «چرا توقف» into noise.
export const critiqueStance = z.enum(["STRENGTH", "WEAKNESS", "OPPORTUNITY", "THREAT"]);
export const defenseStance = z.enum(["WHY_CONTINUE", "WHY_STOP", "QUESTION"]);

export function stanceKindError(kind: string, stance: string): string | null {
  if (kind === "CRITIQUE") {
    return stance === "" || critiqueStance.safeParse(stance).success
      ? null
      : "برای نقد، وضعیت باید یکی از قوت/ضعف/فرصت/تهدید باشد.";
  }
  if (kind === "DEFENSE") {
    return stance === "" || defenseStance.safeParse(stance).success
      ? null
      : "برای دفاع، وضعیت باید یکی از چرا-ادامه/چرا-توقف/پرسش باشد.";
  }
  return stance === "" ? null : "وضعیت فقط برای نقد و دفاع معنا دارد.";
}

const launchItemCreateBase = z.object({
  kind: launchItemKind.default("ROADMAP"),
  stance: z.string().trim().max(20).default(""),
  title: z.string().trim().min(2, "عنوان الزامی است").max(200),
  detail: z.string().max(4000).default(""),
  action: z.string().max(2000).default(""),
  sourceUrl: z.string().max(2048).optional().nullable(),
});

export const launchItemCreateSchema = launchItemCreateBase.superRefine((v, ctx) => {
  const err = stanceKindError(v.kind, v.stance);
  if (err) ctx.addIssue({ code: "custom", path: ["stance"], message: err });
});

// PATCH stays partial (module-schemas contract: absent field must stay
// undefined, never flipped); the route re-validates the kind/stance pair on
// the merged result.
export const launchItemUpdateSchema = z.object({
  kind: launchItemKind.optional(),
  stance: z.string().trim().max(20).optional(),
  title: z.string().trim().min(2).max(200).optional(),
  detail: z.string().max(4000).optional(),
  action: z.string().max(2000).optional(),
  status: z.enum(["OPEN", "DONE"]).optional(),
  sourceUrl: z.string().max(2048).optional().nullable(),
});

// «پایان ساخت» — completing a project is a real lifecycle decision, so the
// reason is mandatory and journaled as Decision(kind EXIT) (law: هیچ‌چیز
// بی‌جواب نمی‌ماند).
export const projectCompleteSchema = z.object({
  reason: z.string().trim().min(5, "ثبت دلیل پایان ساخت الزامی است").max(1000),
});

// ---------- tasks ----------
export const taskPriority = z.enum(["LOW", "MEDIUM", "HIGH", "CRITICAL"]);
export const taskStatus = z.enum([
  "TODO",
  "IN_PROGRESS",
  "BLOCKED",
  "REVIEW",
  "DONE",
  "CANCELLED",
]);

export const taskCreateSchema = z.object({
  projectId: idString,
  milestoneId: idString.optional().nullable(),
  phaseId: idString.optional().nullable(),
  keyResultId: idString.optional().nullable(),
  title: z.string().trim().min(2, "عنوان وظیفه الزامی است").max(200),
  description: z.string().max(5000).default(""),
  priority: taskPriority.default("MEDIUM"),
  estimatedMinutes: z.number().int().min(5, "حداقل ۵ دقیقه").max(1200),
  startDate: isoDate,
  dueDate: isoDate,
  acceptanceCriteria: z.string().max(2000).default(""),
});

export const taskUpdateSchema = z.object({
  title: z.string().trim().min(2).max(200).optional(),
  description: z.string().max(5000).optional(),
  priority: taskPriority.optional(),
  estimatedMinutes: z.number().int().min(5).max(1200).optional(),
  startDate: isoDate,
  dueDate: isoDate,
  milestoneId: idString.nullable().optional(),
  phaseId: idString.nullable().optional(),
  keyResultId: idString.nullable().optional(),
  acceptanceCriteria: z.string().max(2000).optional(),
  notes: z.string().max(5000).optional(),
  status: taskStatus.optional(),
  // Wave #80 — the pause ledger fields. REQUIRED (server-side) when the
  // patch moves a task INTO BLOCKED: a pause without a reason is never
  // recorded, and hiding the UI button would not be enforcement.
  pauseCategory: z
    .enum(["PERSONAL", "TECHNICAL", "RESOURCE_MISSING", "NEW_PRIORITY", "ENERGY", "OTHER"])
    .optional(),
  pauseReason: z.string().trim().min(1).max(2000).optional(),
  pauseNextAction: z.string().trim().min(1).max(2000).optional(),
});

export const taskCompleteSchema = z.object({
  evidenceNote: z.string().max(2000).optional(),
  evidenceUrl: z.string().max(2048).optional(),
});

export const taskDependencySchema = z.object({
  dependsOnTaskId: idString,
});

export const checklistSchema = z.object({
  text: z.string().trim().min(1).max(300),
});

export const checklistUpdateSchema = z.object({
  done: z.boolean().optional(),
  text: z.string().trim().min(1).max(300).optional(),
});

// ---------- planner ----------
export const plannerGenerateSchema = z.object({
  date: dayString.optional(),
  replacePending: z.boolean().default(true),
});

export const plannerItemUpdateSchema = z.object({
  done: z.boolean().optional(),
  movedReason: z.string().max(500).optional(),
  plannedMinutes: z.number().int().min(5).max(600).optional(),
});

export const restDaySchema = z.object({
  date: dayString.optional(),
  isRestDay: z.boolean(),
});

export const reflectionSchema = z.object({
  date: dayString.optional(),
  reflection: z.string().max(2000),
});

export const planItemCreateSchema = z.object({
  date: dayString.optional(),
  title: z.string().trim().min(2).max(200),
  plannedMinutes: z.number().int().min(5).max(600),
  taskId: idString.optional(),
});

// ---------- focus ----------
export const focusStartSchema = z.object({
  taskId: idString,
  plannedMinutes: z.number().int().min(5).max(240).default(25),
});

export const focusStopSchema = z.object({
  result: z.string().max(2000).default(""),
  notes: z.string().max(2000).default(""),
});

// ---------- time entries ----------
export const timeEntryCreateSchema = z.object({
  taskId: idString,
  minutes: z.number().int().min(1).max(960),
  startedAt: isoDate,
  note: z.string().max(1000).default(""),
});

// ---------- evidence ----------
export const evidenceType = z.enum([
  "LINK",
  "NOTE",
  "REPORT",
  "IMAGE",
  "FILE",
  "TEST_RESULT",
  "RECEIPT",
]);

// P1 wave 0.30.0 — the revenue-relevance tag that feeds the deterministic
// verification levels (L1–L6). User-set, never AI-assigned; NONE never counts.
export const revenueSignalType = z.enum(["NONE", "MARKET", "CUSTOMER", "INTENT"]);

export const evidenceCreateSchema = z.object({
  projectId: idString.optional().nullable(),
  taskId: idString.optional().nullable(),
  keyResultId: idString.optional().nullable(),
  // P1 wave 0.30.0 — the revenue-chain links (ownership-checked in the route).
  experimentId: idString.optional().nullable(),
  opportunityId: idString.optional().nullable(),
  revenueSignal: revenueSignalType.default("NONE"),
  type: evidenceType.default("NOTE"),
  title: z.string().trim().min(1).max(200),
  url: z.string().max(2048).optional().nullable(),
  content: z.string().max(8000).default(""),
});

// ---------- objectives & key results (wave 0.27.0-B) ----------
// The measurable bridge from the Personal Operating Profile's aspirations to
// daily execution. Values are the user's REAL numbers; the engine derives
// progress from them, never the other way around.
export const objectiveHorizon = z.enum(["QUARTER", "YEAR", "LONG"]);
export const objectiveStatus = z.enum(["ACTIVE", "ACHIEVED", "DROPPED"]);
export const keyResultDirection = z.enum(["UP", "DOWN"]);
export const keyResultStatus = z.enum(["OPEN", "HIT", "MISSED", "DROPPED"]);

const okrNumber = z.number().finite().min(-1e12).max(1e12);

export const objectiveCreateSchema = z.object({
  title: z.string().trim().min(2, "عنوان هدف الزامی است").max(200),
  description: z.string().max(2000).default(""),
  horizon: objectiveHorizon.default("QUARTER"),
  dueDate: isoDate.optional().nullable(),
});

export const objectiveUpdateSchema = z.object({
  title: z.string().trim().min(2).max(200).optional(),
  description: z.string().max(2000).optional(),
  horizon: objectiveHorizon.optional(),
  status: objectiveStatus.optional(),
  dueDate: isoDate.nullable().optional(),
});

export const keyResultCreateSchema = z.object({
  title: z.string().trim().min(2, "عنوان نتیجهٔ کلیدی الزامی است").max(200),
  unit: z.string().trim().min(1).max(40).default("عدد"),
  direction: keyResultDirection.default("UP"),
  startValue: okrNumber.default(0),
  targetValue: okrNumber,
  currentValue: okrNumber.default(0),
  dueDate: isoDate.optional().nullable(),
});

export const keyResultUpdateSchema = z.object({
  title: z.string().trim().min(2).max(200).optional(),
  unit: z.string().trim().min(1).max(40).optional(),
  direction: keyResultDirection.optional(),
  startValue: okrNumber.optional(),
  targetValue: okrNumber.optional(),
  currentValue: okrNumber.optional(),
  status: keyResultStatus.optional(),
  dueDate: isoDate.nullable().optional(),
});

// ---------- settings ----------
export const settingsUpdateSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  // Wave 0.27.0-C — the user's own honest monthly AI ceiling (0 = uncapped).
  // Enforcement lives in src/lib/ai/quota.ts; the usage+cap state is visible
  // in the AI status panel so the contract stays observable.
  aiMonthlyRequestCap: z.number().int().min(0).max(10_000).optional(),
  theme: z
    .enum([
      "SYSTEM",
      "LIGHT",
      "DARK",
      "OCEAN",
      "FOREST",
      "SUNSET",
      "SEPIA",
      "MIDNIGHT",
      "AURORA",
      "EMERALD_GOLD",
      "OF_LIGHT",
      "OF_CREAM",
      "OF_ROSE",
      "OF_MINT",
      "OF_SAND",
      "OF_WARM",
      "OF_DARK",
      "OF_NIGHT",
      "OF_FOREST",
      "OF_OCEAN",
      "OF_MOCHA",
      "OF_NEON",
    ])
    .optional(),
  timezone: z
    .string()
    .max(64)
    .refine((v) => {
      try {
        new Intl.DateTimeFormat("en-CA", { timeZone: v }).format(new Date());
        return true;
      } catch {
        return false;
      }
    }, "منطقه زمانی نامعتبر است")
    .optional(),
  dailyCapacityMinutes: z.number().int().min(15).max(720).optional(),
  currency: z.string().trim().min(2).max(8).optional(),
  // ── Focus timer preferences (wave #68 — «تمرکز حرفه‌ای‌تر») ──
  // Same integer envelope as focusStartSchema (5–240); goal 0 = off.
  focusDefaultMinutes: z.number().int().min(5).max(240).optional(),
  focusDurations: z.array(z.number().int().min(5).max(240)).min(1).max(10).optional(),
  focusDailyGoalMinutes: z.number().int().min(0).max(960).optional(),
  // ── AI Agent preferences (wave #69 — «ایجنت هوشمند») ──
  // Bounded like every other pref: the parser (src/lib/agent-prefs.ts) is
  // the honest fallback authority; the schema is the input gate.
  agentPrefs: z
    .object({
      maxActionsPerDay: z.number().int().min(1).max(50),
      quietStartHour: z.number().int().min(0).max(23),
      quietEndHour: z.number().int().min(0).max(23),
    })
    .optional(),
  // ── Personal Operating Profile ──
  skills: z.array(z.string().trim().min(1).max(60)).max(30).optional(),
  weeklyFreeHours: z.number().int().min(0).max(100).optional(),
  budgetCap: z.number().int().min(0).max(1_000_000_000_000).optional(),
  devices: z.string().max(500).optional(),
  experienceLevel: z.enum(["BEGINNER", "INTERMEDIATE", "EXPERIENCED", "EXPERT", "UNKNOWN"]).optional(),
  projectPreferences: z.string().max(2000).optional(),
  automationLevel: z.enum(["LOW", "MEDIUM", "HIGH", "UNKNOWN"]).optional(),
  constraints: z.string().max(2000).optional(),
  shortTermGoals: z.string().max(2000).optional(),
  longTermGoals: z.string().max(2000).optional(),
  // ── P1-W2 (wave 0.31.0) — Revenue Profile completion (§7.1). Empty =
  // honest "not provided yet"; the radar reports it as an explicit gap.
  languages: z.string().max(500).optional(),
  marketRegion: z.string().max(500).optional(),
  paymentConstraints: z.string().max(500).optional(),
  availableResources: z.string().max(500).optional(),
  // ── Adaptive persistence caps (wave #82 — «موتور پایداری و حافظهٔ راهبرد») ──
  // Backend-enforced attempt ceilings; 0 time/cost = honestly unbounded.
  persistenceAttemptsPerStrategy: z.number().int().min(1).max(10).optional(),
  persistenceStrategies: z.number().int().min(1).max(10).optional(),
  persistenceTotalAttempts: z.number().int().min(1).max(50).optional(),
  persistenceTimeBudgetMinutes: z.number().int().min(0).max(1_000_000).optional(),
  persistenceCostBudget: z.number().int().min(0).max(1_000_000_000_000).optional(),
  // ── Stale escalation reminder (wave #83) — the adaptive twin of
  // PAUSE_STALE_HOURS: 0 = the reminder is honestly OFF, never a fake
  // "no stale escalations".
  escalationStaleHours: z.number().int().min(0).max(720).optional(),
  // Set to true only by the profile-save action → stamps profileCompletedAt.
  markProfileComplete: z.boolean().optional(),
});

// ---------- agent (wave #69 — «ایجنت هوشمند» + wave 0.26.2 — «پنج سطح مجوز») ----------
// The API accepts the six canonical tiers PLUS the legacy "PILOT" input so
// an older client never breaks; the service normalizes PILOT → OPERATOR
// before it touches a row (agent-prefs.ts is the single alias authority).
export const AGENT_MODE_VALUES = [
  "OFF",
  "OBSERVER",
  "ADVISOR",
  "COPILOT",
  "OPERATOR",
  "SUPERVISOR",
  "PILOT", // legacy input alias — normalized to OPERATOR on write
] as const;
export const agentModeSchema = z.object({
  mode: z.enum(AGENT_MODE_VALUES),
});
export const agentKillSchema = z.object({
  reason: z.string().trim().max(300).optional().nullable(),
});

// ---------- decisions ----------
export const decisionCreateSchema = z.object({
  projectId: idString.optional().nullable(),
  kind: z
    .enum(["GENERAL", "PROJECT_SWITCH", "RECOVERY", "EXIT", "STOP", "RESUME"])
    .default("GENERAL"),
  title: z.string().trim().min(2).max(200),
  reason: z.string().max(2000).default(""),
  evidence: z.string().max(2000).default(""),
  rejectedOptions: z.string().max(2000).default(""),
  expectedOutcome: z.string().max(2000).default(""),
  evaluateAt: isoDate,
});

// ---------- finance ----------
// Amounts are integer minor currency units — TOMAN since the 2026-12-18 wave-#85
// conversion (legacy IRR rows were rewritten ÷10 by the migration). Never negative, never
// fractional — the finance engine (modules/finance/calc.ts) is integer-only so
// potential / received / pending / expenses / net never drift.
export const financeTxType = z.enum(["INCOME", "EXPENSE"]);
export const financeTxStatus = z.enum(["PENDING", "COMPLETED"]);
// P1 wave 0.30.0 — the spec's five revenue states. ACTUAL + COMPLETED INCOME
// = received; COMMITTED/INVOICED are the honest middle rungs — a contract
// signed or an invoice issued is REAL, but it is not yet received money.
export const financeTxKind = z.enum([
  "ACTUAL",
  "ESTIMATED",
  "POTENTIAL",
  "COMMITTED",
  "INVOICED",
]);
export const requiredDate = z
  .string()
  .refine((v) => !Number.isNaN(Date.parse(v)), { message: "تاریخ نامعتبر است" });

export const financeTxCreateSchema = z.object({
  projectId: idString.optional().nullable(),
  evidenceId: idString.optional().nullable(),
  // P1 wave 0.30.0 — revenue attribution (all optional, ownership-checked in
  // the route). revenueModel / acquisitionChannel are the user's free-text
  // snapshots — never AI-filled.
  customerId: idString.optional().nullable(),
  opportunityId: idString.optional().nullable(),
  revenueModel: z.string().trim().max(200).default(""),
  acquisitionChannel: z.string().trim().max(120).default(""),
  type: financeTxType,
  status: financeTxStatus.default("COMPLETED"),
  kind: financeTxKind.default("ACTUAL"),
  amount: z
    .number()
    .int("مبلغ باید عدد صحیح باشد")
    .min(1, "مبلغ باید بزرگ‌تر از صفر باشد")
    .max(1_000_000_000_000, "مبلغ بیش از حد مجاز است"),
  category: z.string().trim().max(60).default(""),
  description: z.string().max(2000).default(""),
  occurredAt: requiredDate,
});

// Update schema is NOT .partial() of the create schema: zod keeps .default()
// values for absent keys, which would silently rewrite status/amount on a
// partial PATCH (e.g. flipping a PENDING transaction back to COMPLETED).
// Every field is explicitly optional with NO default.
export const financeTxUpdateSchema = z.object({
  projectId: idString.nullable().optional(),
  evidenceId: idString.nullable().optional(),
  customerId: idString.nullable().optional(),
  opportunityId: idString.nullable().optional(),
  revenueModel: z.string().trim().max(200).optional(),
  acquisitionChannel: z.string().trim().max(120).optional(),
  type: financeTxType.optional(),
  status: financeTxStatus.optional(),
  kind: financeTxKind.optional(),
  amount: z
    .number()
    .int("مبلغ باید عدد صحیح باشد")
    .min(1, "مبلغ باید بزرگ‌تر از صفر باشد")
    .max(1_000_000_000_000, "مبلغ بیش از حد مجاز است")
    .optional(),
  category: z.string().trim().max(60).optional(),
  description: z.string().max(2000).optional(),
  occurredAt: requiredDate.optional(),
});

// ---------- customers (P1 wave 0.30.0 — the first-customer ledger) ----------
// Honest by construction: every descriptive field is optional free text the
// user enters; conversion is NEVER stored — it is derived from attributed
// completed INCOME transactions, so no stored flag can drift from the ledger.
export const customerSource = z.enum(["MANUAL", "OPPORTUNITY", "REFERRAL", "MARKETPLACE", "DIRECT"]);
export const customerStatus = z.enum(["LEAD", "ACTIVE", "CHURNED"]);

export const customerCreateSchema = z.object({
  displayName: z.string().trim().min(1, "نام مشتری الزامی است").max(120),
  contactNote: z.string().trim().max(500).default(""),
  source: customerSource.default("MANUAL"),
  acquisitionChannel: z.string().trim().max(120).default(""),
  status: customerStatus.default("LEAD"),
  opportunityId: idString.optional().nullable(),
  projectId: idString.optional().nullable(),
  firstContactAt: requiredDate.optional().nullable(),
  notes: z.string().max(2000).default(""),
});

// Explicit optional fields, NO defaults (same PATCH rule as finance).
export const customerUpdateSchema = z.object({
  displayName: z.string().trim().min(1).max(120).optional(),
  contactNote: z.string().trim().max(500).optional(),
  source: customerSource.optional(),
  acquisitionChannel: z.string().trim().max(120).optional(),
  status: customerStatus.optional(),
  opportunityId: idString.nullable().optional(),
  projectId: idString.nullable().optional(),
  firstContactAt: requiredDate.nullable().optional(),
  notes: z.string().max(2000).optional(),
});

// P1-W3 wave 0.32.0 — one structured post-sale feedback conversation: what
// the customer actually said (required) and what the offer will change
// because of it (optional). The user's own record — never AI-generated.
// Feedback rows are records, not drafts: no PATCH — a wrong entry is deleted
// and re-recorded, so the log stays an honest append/delete history.
export const customerFeedbackCreateSchema = z.object({
  summary: z.string().trim().min(1, "متن بازخورد الزامی است").max(2000),
  changeProposal: z.string().trim().max(2000).default(""),
  occurredAt: requiredDate.optional().nullable(),
});

// ---------- opportunities (رادار فرصت‌های درآمدی) ----------
// "AI" = a hypothesis the user explicitly saved from the advisory AI radar —
// provenance stays honest: AI proposals are never auto-persisted and always
// land with credibility UNKNOWN until the user reviews them.
export const opportunitySourceType = z.enum([
  "MANUAL",
  "AI",
  "WEB",
  "NEWS",
  "REPORT",
  "GITHUB",
  "PLATFORM",
  "PARTNERSHIP",
  "API",
]);
export const opportunityCredibility = z.enum(["HIGH", "MEDIUM", "LOW", "UNKNOWN"]);
export const opportunityStatus = z.enum(["NEW", "REVIEWING", "ACTED", "DISMISSED"]);

export const opportunityCreateSchema = z.object({
  title: z.string().trim().min(2, "عنوان فرصت الزامی است").max(200),
  description: z.string().max(4000).default(""),
  sourceUrl: z.string().trim().max(2048).default(""),
  sourceType: opportunitySourceType.default("MANUAL"),
  credibility: opportunityCredibility.default("UNKNOWN"),
  pros: z.array(z.string().trim().min(1).max(300)).max(10).default([]),
  cons: z.array(z.string().trim().min(1).max(300)).max(10).default([]),
  suggestedAction: z.string().max(1000).default(""),
  relatedIdeaId: idString.optional().nullable(),
  notes: z.string().max(4000).default(""),
});

export const opportunityUpdateSchema = z.object({
  title: z.string().trim().min(2).max(200).optional(),
  description: z.string().max(4000).optional(),
  sourceUrl: z.string().trim().max(2048).optional(),
  sourceType: opportunitySourceType.optional(),
  credibility: opportunityCredibility.optional(),
  pros: z.array(z.string().trim().min(1).max(300)).max(10).optional(),
  cons: z.array(z.string().trim().min(1).max(300)).max(10).optional(),
  suggestedAction: z.string().max(1000).optional(),
  relatedIdeaId: idString.nullable().optional(),
  status: opportunityStatus.optional(),
  notes: z.string().max(4000).optional(),
  // ── P1-W2 (wave 0.31.0) — the §7.4 acquisition plan: user-owned free text,
  // one JSON document per opportunity. Optional partial update.
  acquisitionPlan: acquisitionPlanSchema.optional(),
});

// ---------- risks ----------
export const riskStatus = z.enum(["OPEN", "MONITORING", "MITIGATED", "CLOSED"]);

export const riskCreateSchema = z.object({
  projectId: idString.optional().nullable(),
  title: z.string().trim().min(2, "عنوان ریسک الزامی است").max(200),
  description: z.string().max(2000).default(""),
  probability: z.number().int().min(1, "احتمال باید بین ۱ تا ۵ باشد").max(5).default(3),
  impact: z.number().int().min(1, "اثر باید بین ۱ تا ۵ باشد").max(5).default(3),
  mitigation: z.string().max(2000).default(""),
  contingency: z.string().max(2000).default(""),
  status: riskStatus.default("OPEN"),
});

// See financeTxUpdateSchema — explicit optional fields, no defaults.
export const riskUpdateSchema = z.object({
  projectId: idString.nullable().optional(),
  title: z.string().trim().min(2).max(200).optional(),
  description: z.string().max(2000).optional(),
  probability: z.number().int().min(1).max(5).optional(),
  impact: z.number().int().min(1).max(5).optional(),
  mitigation: z.string().max(2000).optional(),
  contingency: z.string().max(2000).optional(),
  status: riskStatus.optional(),
});

// ---------- experiments ----------
// Result is a user-confirmed verdict (master prompt §13): the system — and any
// AI output — never declares an experiment confirmed or rejected on its own.
export const experimentStatus = z.enum(["PLANNED", "RUNNING", "DONE", "CANCELLED"]);
export const experimentResult = z.enum(["CONFIRMED", "REJECTED", "UNCLEAR"]);

export const experimentCreateSchema = z.object({
  projectId: idString.optional().nullable(),
  // P1 wave 0.30.0 — the revenue-chain link (ownership-checked in the route).
  opportunityId: idString.optional().nullable(),
  title: z.string().trim().min(2, "عنوان آزمایش الزامی است").max(200),
  hypothesis: z.string().max(2000).default(""),
  method: z.string().max(2000).default(""),
  metricTarget: z.string().max(500).default(""),
  costNotes: z.string().max(1000).default(""),
  status: experimentStatus.default("PLANNED"),
  result: experimentResult.optional(),
});

// See financeTxUpdateSchema — explicit optional fields, no defaults.
export const experimentUpdateSchema = z.object({
  projectId: idString.nullable().optional(),
  opportunityId: idString.nullable().optional(),
  title: z.string().trim().min(2).max(200).optional(),
  hypothesis: z.string().max(2000).optional(),
  method: z.string().max(2000).optional(),
  metricTarget: z.string().max(500).optional(),
  costNotes: z.string().max(1000).optional(),
  status: experimentStatus.optional(),
  result: experimentResult.optional(),
});

// ---------- decisions ----------
export const decisionStatus = z.enum(["OPEN", "EVALUATED"]);

export const decisionUpdateSchema = z.object({
  projectId: idString.nullable().optional(),
  kind: z
    .enum(["GENERAL", "PROJECT_SWITCH", "RECOVERY", "EXIT", "STOP", "RESUME"])
    .optional(),
  title: z.string().trim().min(2).max(200).optional(),
  reason: z.string().max(2000).optional(),
  evidence: z.string().max(2000).optional(),
  rejectedOptions: z.string().max(2000).optional(),
  expectedOutcome: z.string().max(2000).optional(),
  actualOutcome: z.string().max(2000).optional(),
  evaluateAt: isoDate,
  status: decisionStatus.optional(),
});

export type IdeaCreateInput = z.infer<typeof ideaCreateSchema>;
export type IdeaScoreInput = z.infer<typeof ideaScoreSchema>;
export type ProjectCreateInput = z.infer<typeof projectCreateSchema>;
export type TaskCreateInput = z.infer<typeof taskCreateSchema>;
export type FinanceTxInput = z.infer<typeof financeTxCreateSchema>;
export type RiskInput = z.infer<typeof riskCreateSchema>;
export type ExperimentInput = z.infer<typeof experimentCreateSchema>;
export type OpportunityInput = z.infer<typeof opportunityCreateSchema>;
