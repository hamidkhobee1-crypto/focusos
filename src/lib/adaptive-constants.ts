/**
 * Wave #82 — «Adaptive Persistence & Strategy Memory» shared constants.
 *
 * The Bounded Persistence Engine + the Strategy Memory Engine. This file
 * must stay free of any server-only import (db) — it rides the client
 * bundle, exactly like src/lib/pause-constants.ts.
 *
 * The founding principle (owner's own words, kept as the contract):
 * «شکست یک روش، به معنای پایان تلاش برای رسیدن به هدف نیست» — a failed
 * METHOD is not the end of the pursuit. But the system must never enter an
 * endless loop of identical retries either. The caps below are the honest
 * middle: per-strategy cap (default 3 FAILED attempts) hard-stops THAT
 * strategy — never the task, never the project; after the distinct-strategy
 * cap (default 3), the engine STOPS and hands a decision report to the
 * user. Reaching any cap never auto-cancels a task and never changes a
 * goal: the method is the system's to advise on; the goal is the user's.
 */

/** Outcome of a closed attempt — the five-state honesty of §3.5. */
export const ATTEMPT_OUTCOMES = ["SUCCEEDED", "PARTIAL", "UNRESOLVED", "FAILED"] as const;
export type AttemptOutcome = (typeof ATTEMPT_OUTCOMES)[number];

/** The eleven failure categories of §2.4 — minimum required set. */
export const FAILURE_CATEGORIES = [
  "TECHNICAL",
  "RESOURCE_MISSING",
  "KNOWLEDGE_GAP",
  "TOOL_LIMITATION",
  "PLANNING_ERROR",
  "WRONG_ASSUMPTION",
  "EXTERNAL_DEPENDENCY",
  "TIME_CONSTRAINT",
  "BUDGET_CONSTRAINT",
  "EXECUTION_ERROR",
  "UNDEFINED_REQUIREMENT",
] as const;
export type FailureCategory = (typeof FAILURE_CATEGORIES)[number];

/** Is this failure final, temporary, externally bounded — or simply unknown? */
export const FAILURE_TEMPORALITIES = [
  "DEFINITIVE",
  "TEMPORARY",
  "EXTERNAL_LIMITATION",
  "UNKNOWN",
] as const;
export type FailureTemporality = (typeof FAILURE_TEMPORALITIES)[number];

/** The failure ANALYSIS's own confidence — a guess is never sold as certainty. */
export const FAILURE_CONFIDENCES = ["LOW", "MEDIUM", "HIGH"] as const;
export type FailureConfidence = (typeof FAILURE_CONFIDENCES)[number];

/** The explicit human decisions that answer an escalation (§4). */
export const REVIEW_DECISIONS = [
  "CONTINUE_NEW_ROUND",
  "RESCOPE",
  "PAUSE_FOR_RESOURCES",
  "CONCLUDE_MANUALLY",
] as const;
export type ReviewDecision = (typeof REVIEW_DECISIONS)[number];

/** Default caps (user-configurable in Settings, bounded 1–10 / 1–50). */
export const ADAPTIVE_DEFAULTS = {
  attemptsPerStrategy: 3,
  strategies: 3,
  totalAttempts: 9,
  timeBudgetMinutes: 0,
  costBudget: 0,
} as const;

/**
 * Similarity threshold above which a new strategy title is treated as the
 * SAME strategy (a rename or parameter tweak cannot dodge the per-strategy
 * cap). 0.6 on the normalized token Jaccard — documented, tested, and
 * deliberately conservative: genuinely different approaches score well
 * below it, cosmetic rewording well above.
 */
export const STRATEGY_SIMILARITY_THRESHOLD = 0.6;

/**
 * Task-title similarity above which another task counts as a SIMILAR task
 * for the Strategy Memory's advisory retrieval (§3.3–§3.4). Advisory only —
 * another task's history never hard-blocks anything.
 */
export const SIMILAR_TASK_THRESHOLD = 0.3;

/** Persian labels — single source of truth for server and client. */
export const ATTEMPT_OUTCOME_LABELS: Record<AttemptOutcome, string> = {
  SUCCEEDED: "موفق",
  PARTIAL: "ناقص",
  UNRESOLVED: "نامشخص",
  FAILED: "ناموفق",
};

export const FAILURE_CATEGORY_LABELS: Record<FailureCategory, string> = {
  TECHNICAL: "خطای فنی",
  RESOURCE_MISSING: "کمبود منابع",
  KNOWLEDGE_GAP: "کمبود دانش",
  TOOL_LIMITATION: "محدودیت ابزار",
  PLANNING_ERROR: "خطای برنامه‌ریزی",
  WRONG_ASSUMPTION: "فرضیهٔ نادرست",
  EXTERNAL_DEPENDENCY: "وابستگی خارجی",
  TIME_CONSTRAINT: "محدودیت زمان",
  BUDGET_CONSTRAINT: "محدودیت بودجه",
  EXECUTION_ERROR: "خطای اجرا",
  UNDEFINED_REQUIREMENT: "نیازمندی نامشخص",
};

export const FAILURE_TEMPORALITY_LABELS: Record<FailureTemporality, string> = {
  DEFINITIVE: "قطعی",
  TEMPORARY: "موقت",
  EXTERNAL_LIMITATION: "محدودیت بیرونی",
  UNKNOWN: "نامشخص",
};

export const FAILURE_CONFIDENCE_LABELS: Record<FailureConfidence, string> = {
  LOW: "کم",
  MEDIUM: "متوسط",
  HIGH: "زیاد",
};

export const REVIEW_DECISION_LABELS: Record<ReviewDecision, string> = {
  CONTINUE_NEW_ROUND: "ادامه با دور تازهٔ تلاش",
  RESCOPE: "بازتعریف محدوده",
  PAUSE_FOR_RESOURCES: "توقف تا فراهم‌شدن منابع",
  CONCLUDE_MANUALLY: "خاتمهٔ دستی با تصمیم من",
};

export const CAP_EXCEEDED_LABELS = {
  STRATEGY_CAP_REACHED: "سقف تلاش‌های این راهبرد پر شده است",
  HUMAN_REVIEW_REQUIRED: "بررسی انسانی لازم است",
  BUDGET_EXHAUSTED: "سقف منابع پر شده است",
  OPEN_ATTEMPT_EXISTS: "یک تلاش باز برای این وظیفه وجود دارد",
} as const;
