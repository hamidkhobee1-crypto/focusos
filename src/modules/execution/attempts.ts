/**
 * Wave #82 — «Adaptive Persistence & Strategy Memory» (موتور پایداری هوشمند
 * + حافظهٔ راهبردها) — the execution-core engines, backend-enforced.
 *
 * Bounded Persistence Engine (startAttempt/closeAttempt/deriveTaskGuard):
 *   - Caps are enforced at START time, in the BACKEND (hiding buttons is not
 *     enforcement — the wave-#80 lesson, applied here too):
 *       · per-STRATEGY cap (default 3 FAILED attempts): a rename or a
 *         parameter tweak of a failed strategy is caught by the normalized
 *         fingerprint similarity (≥0.6) and hard-stops THAT strategy only —
 *         never the task, never the project.
 *       · distinct-strategy cap (default 3 failed independent strategies) and
 *         the total-attempts cap (default 9): the engine STOPS and hands a
 *         decision report to the user — no auto-cancel, no auto-abandon, no
 *         goal change, ever.
 *       · time/cost budgets (optional, 0 = honestly unbounded): exhausted
 *         budgets block NEW attempts, never the recording of a finished one.
 *   - One OPEN attempt per task (a clean state machine; idempotent, retry-safe).
 *   - Re-attempting a strategy similar to ANY previously failed one of the
 *     same task requires a stated reuse justification (§3.3: a past failure
 *     is never a permanent ban — conditions may have changed).
 *
 * Strategy Memory Engine (memoryForTask): before a strategy is chosen the
 * related experience is retrieved — same task, same project, similar tasks —
 * and aggregated per strategy fingerprint. Memory is ADVISORY: entries carry
 * real sample counts and an explicit advisory flag; an uncertain experience
 * never becomes a hard rule (§3.5). Privacy: memory is strictly per-user —
 * nothing crosses accounts (no shared/global store exists at all).
 *
 * Invariants (each pinned by tests):
 *   - The engine NEVER writes Task.status — completing/cancelling a task is
 *     the real flow's own law (acceptance criteria + checklist); a closed
 *     task auto-closes its OPEN attempts as UNRESOLVED with an honest note.
 *   - Every write is audited; every surfaced number is real (a zero is a
 *     real zero, missing data is null — never fabricated).
 */

import { db } from "@/lib/db";
import { ApiError } from "@/lib/api/api-error";
import { writeAudit } from "@/lib/audit";
import {
  ADAPTIVE_DEFAULTS,
  ATTEMPT_OUTCOMES,
  FAILURE_CATEGORIES,
  FAILURE_CONFIDENCES,
  FAILURE_TEMPORALITIES,
  REVIEW_DECISIONS,
  STRATEGY_SIMILARITY_THRESHOLD,
  type AttemptOutcome,
  type FailureCategory,
  type FailureConfidence,
  type FailureTemporality,
  type ReviewDecision,
} from "@/lib/adaptive-constants";
import { isSameStrategy, areSimilarTasks, strategyKey, tokens } from "@/lib/strategy-similarity";
import { weekStartString, isValidDayString, dayStringInTz, startOfDayInTz } from "@/lib/time";

export {
  ADAPTIVE_DEFAULTS,
  ATTEMPT_OUTCOMES,
  FAILURE_CATEGORIES,
  FAILURE_CONFIDENCES,
  FAILURE_TEMPORALITIES,
  REVIEW_DECISIONS,
};
export type { AttemptOutcome, FailureCategory, FailureConfidence, FailureTemporality, ReviewDecision };

type Tx = Parameters<Parameters<typeof db.$transaction>[0]>[0];
type DbLike = typeof db | Tx;

/** Task statuses that can carry a new strategy attempt. */
const OPEN_TASK_STATUSES = ["TODO", "IN_PROGRESS", "REVIEW", "BLOCKED"] as const;

export interface AdaptiveCaps {
  attemptsPerStrategy: number;
  strategies: number;
  totalAttempts: number;
  timeBudgetMinutes: number; // 0 = honestly unbounded
  costBudget: number; // 0 = honestly unbounded
}

function clampInt(value: number | null | undefined, min: number, max: number, fallback: number): number {
  if (value === null || value === undefined || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, Math.trunc(value)));
}

/** Caps from the user's settings row (missing row/fields → honest defaults). */
export function capsFromSettings(settings: {
  persistenceAttemptsPerStrategy?: number | null;
  persistenceStrategies?: number | null;
  persistenceTotalAttempts?: number | null;
  persistenceTimeBudgetMinutes?: number | null;
  persistenceCostBudget?: number | null;
} | null | undefined): AdaptiveCaps {
  return {
    attemptsPerStrategy: clampInt(settings?.persistenceAttemptsPerStrategy, 1, 10, ADAPTIVE_DEFAULTS.attemptsPerStrategy),
    strategies: clampInt(settings?.persistenceStrategies, 1, 10, ADAPTIVE_DEFAULTS.strategies),
    totalAttempts: clampInt(settings?.persistenceTotalAttempts, 1, 50, ADAPTIVE_DEFAULTS.totalAttempts),
    timeBudgetMinutes: clampInt(settings?.persistenceTimeBudgetMinutes, 0, 1_000_000, 0),
    costBudget: clampInt(settings?.persistenceCostBudget, 0, 1_000_000_000_000, 0),
  };
}

export async function getAdaptiveCaps(userId: string): Promise<AdaptiveCaps> {
  const settings = await db.userSettings.findUnique({ where: { userId } });
  return capsFromSettings(settings);
}

/**
 * Wave #83 — the per-user stale-escalation reminder threshold. 72h default
 * (the PAUSE_STALE_HOURS twin); 0 = the reminder is honestly OFF. Clamped
 * 0–720 so a bad value can never create an unbounded heartbeat scan.
 */
export function escalationStaleHoursFromSettings(settings: {
  escalationStaleHours?: number | null;
} | null | undefined): number {
  return clampInt(settings?.escalationStaleHours, 0, 720, 72);
}

/**
 * One greedy chronological similarity cluster of failed attempts. Membership
 * rule: a candidate joins a cluster when it is similar (≥0.6) to ANY existing
 * member — not just the first title. For the anti-retry-loop goal this is the
 * conservative direction (a reworded retry cannot escape through a chain),
 * and the RAW pairwise similarity threshold stays 0.6 — genuinely different
 * approaches score far below it (pinned by the similarity unit tests).
 */
export interface StrategyCluster {
  key: string;
  sampleTitle: string;
  attempts: { id: string; strategyTitle: string; endedAt: Date; failureCategory: string | null }[];
}

export function clusterFailedStrategies(
  failedAttempts: { id: string; strategyTitle: string; strategyKey: string; endedAt: Date | null; failureCategory: string | null }[]
): StrategyCluster[] {
  const clusters: StrategyCluster[] = [];
  for (const attempt of failedAttempts) {
    const existing = clusters.find((c) =>
      c.attempts.some((m) => isSameStrategy(attempt.strategyTitle, m.strategyTitle))
    );
    if (existing) {
      existing.attempts.push({
        id: attempt.id,
        strategyTitle: attempt.strategyTitle,
        endedAt: attempt.endedAt ?? new Date(0),
        failureCategory: attempt.failureCategory,
      });
    } else {
      clusters.push({
        key: attempt.strategyKey || strategyKey(attempt.strategyTitle),
        sampleTitle: attempt.strategyTitle,
        attempts: [
          {
            id: attempt.id,
            strategyTitle: attempt.strategyTitle,
            endedAt: attempt.endedAt ?? new Date(0),
            failureCategory: attempt.failureCategory,
          },
        ],
      });
    }
  }
  return clusters;
}

export interface AttemptGuard {
  caps: AdaptiveCaps;
  openAttemptId: string | null;
  totalAttempts: number; // all-time
  totalAttemptsSinceDecision: number;
  failedAttemptsSinceDecision: number;
  failedClustersSinceDecision: StrategyCluster[];
  failedClustersAllTime: StrategyCluster[];
  distinctFailedStrategiesSinceDecision: number;
  escalateReached: boolean;
  escalateReason: "STRATEGIES" | "TOTAL_ATTEMPTS" | null;
  timeBudgetExhausted: boolean;
  costBudgetExhausted: boolean;
  spentMinutesAllTime: number;
  spentCostAllTime: number;
  lastDecisionAt: string | null;
  lastDecisionDecision: ReviewDecision | null;
}

/**
 * The DERIVED state — no stored flag can drift from the ledger. Counts since
 * the last human decision (the explicit CONTINUE_NEW_ROUND opens a fresh
 * window); time/cost budgets never reset (real resources stay spent).
 */
export async function deriveTaskGuard(dbLike: DbLike, userId: string, taskId: string): Promise<AttemptGuard> {
  const [settings, attempts, lastDecision] = await Promise.all([
    dbLike.userSettings.findUnique({ where: { userId } }),
    dbLike.strategyAttempt.findMany({
      where: { userId, taskId },
      orderBy: { startedAt: "asc" },
      take: 200,
    }),
    dbLike.adaptiveReviewDecision.findFirst({
      where: { userId, taskId },
      orderBy: { createdAt: "desc" },
    }),
  ]);
  const caps = capsFromSettings(settings);
  const since = lastDecision?.createdAt ?? new Date(0);
  const failedAllTime = attempts.filter((a) => a.outcome === "FAILED");
  const failedSince = failedAllTime.filter((a) => a.endedAt && a.endedAt >= since);
  const open = attempts.find((a) => a.outcome === null) ?? null;
  const failedClustersAllTime = clusterFailedStrategies(failedAllTime);
  const failedClustersSinceDecision = clusterFailedStrategies(failedSince);
  const spentMinutesAllTime = attempts.reduce((sum, a) => sum + (a.minutesSpent ?? 0), 0);
  const spentCostAllTime = attempts.reduce((sum, a) => sum + (a.costSpent ?? 0), 0);
  const totalAttemptsSinceDecision = attempts.filter((a) => a.startedAt >= since).length;
  const strategiesReached = failedClustersSinceDecision.length >= caps.strategies;
  const totalReached = totalAttemptsSinceDecision >= caps.totalAttempts;
  return {
    caps,
    openAttemptId: open?.id ?? null,
    totalAttempts: attempts.length,
    totalAttemptsSinceDecision,
    failedAttemptsSinceDecision: failedSince.length,
    failedClustersSinceDecision,
    failedClustersAllTime,
    distinctFailedStrategiesSinceDecision: failedClustersSinceDecision.length,
    escalateReached: strategiesReached || totalReached,
    escalateReason: strategiesReached ? "STRATEGIES" : totalReached ? "TOTAL_ATTEMPTS" : null,
    timeBudgetExhausted: caps.timeBudgetMinutes > 0 && spentMinutesAllTime >= caps.timeBudgetMinutes,
    costBudgetExhausted: caps.costBudget > 0 && spentCostAllTime >= caps.costBudget,
    spentMinutesAllTime,
    spentCostAllTime,
    lastDecisionAt: lastDecision?.createdAt.toISOString() ?? null,
    lastDecisionDecision: (lastDecision?.decision as ReviewDecision | undefined) ?? null,
  };
}

export interface AttemptDto {
  id: string;
  taskId: string;
  taskTitle: string;
  projectId: string;
  strategyTitle: string;
  strategyKey: string;
  hypothesis: string;
  approach: string;
  toolsUsed: string;
  startedAt: string;
  endedAt: string | null;
  outcome: AttemptOutcome | null;
  failureCategory: FailureCategory | null;
  failureReason: string | null;
  failureEvidence: string | null;
  failureConfidence: FailureConfidence | null;
  failureTemporality: FailureTemporality | null;
  successEvidence: string | null;
  resultNote: string | null;
  minutesSpent: number | null;
  costSpent: number | null;
  corrections: string;
  replacesAttemptId: string | null;
  reuseJustification: string | null;
  /** Wave #84 — true for the factual auto record of a REAL task start. */
  autoOpened: boolean;
}

type AttemptRow = {
  id: string;
  taskId: string;
  projectId: string;
  strategyTitle: string;
  strategyKey: string;
  hypothesis: string;
  approach: string;
  toolsUsed: string;
  startedAt: Date;
  endedAt: Date | null;
  outcome: string | null;
  failureCategory: string | null;
  failureReason: string | null;
  failureEvidence: string | null;
  failureConfidence: string | null;
  failureTemporality: string | null;
  successEvidence: string | null;
  resultNote: string | null;
  minutesSpent: number | null;
  costSpent: number | null;
  corrections: string;
  replacesAttemptId: string | null;
  reuseJustification: string | null;
  autoOpened: boolean;
  task: { title: string };
};

function toDto(row: AttemptRow): AttemptDto {
  return {
    id: row.id,
    taskId: row.taskId,
    taskTitle: row.task.title,
    projectId: row.projectId,
    strategyTitle: row.strategyTitle,
    strategyKey: row.strategyKey,
    hypothesis: row.hypothesis,
    approach: row.approach,
    toolsUsed: row.toolsUsed,
    startedAt: row.startedAt.toISOString(),
    endedAt: row.endedAt ? row.endedAt.toISOString() : null,
    outcome: (row.outcome as AttemptOutcome | null) ?? null,
    failureCategory: (row.failureCategory as FailureCategory | null) ?? null,
    failureReason: row.failureReason,
    failureEvidence: row.failureEvidence,
    failureConfidence: (row.failureConfidence as FailureConfidence | null) ?? null,
    failureTemporality: (row.failureTemporality as FailureTemporality | null) ?? null,
    successEvidence: row.successEvidence,
    resultNote: row.resultNote,
    minutesSpent: row.minutesSpent,
    costSpent: row.costSpent,
    corrections: row.corrections,
    replacesAttemptId: row.replacesAttemptId,
    reuseJustification: row.reuseJustification,
    autoOpened: row.autoOpened,
  };
}

function clean(value: string | undefined | null, max = 2000): string {
  return (value ?? "").trim().slice(0, max);
}

export interface StartAttemptResult {
  attempt: AttemptDto;
  guard: AttemptGuard;
  memory: MemoryReport;
}

/**
 * Start a strategy attempt — the cap enforcement point (backend, in this
 * exact order: open-attempt → escalation → budgets → per-strategy cap →
 * reuse justification). The response carries the memory the choice was
 * grounded in (the retrieval the prompt mandates BEFORE selecting).
 */
export async function startAttempt(
  userId: string,
  taskId: string,
  input: {
    strategyTitle: string;
    hypothesis?: string;
    approach?: string;
    toolsUsed?: string;
    replacesAttemptId?: string | null;
    reuseJustification?: string | null;
  },
  ip?: string
): Promise<StartAttemptResult> {
  const strategyTitle = clean(input.strategyTitle, 200);
  if (strategyTitle.length < 3) {
    throw new ApiError(400, "STRATEGY_TITLE_REQUIRED", "عنوان راهبرد باید حداقل سه نویسه باشد.");
  }
  const created = await db.$transaction(async (tx) => {
    const task = await tx.task.findFirst({ where: { id: taskId, userId } });
    if (!task) throw new ApiError(404, "TASK_NOT_FOUND", "وظیفه یافت نشد.");
    if (!(OPEN_TASK_STATUSES as readonly string[]).includes(task.status)) {
      throw new ApiError(400, "TASK_CLOSED", "وظیفهٔ انجام‌شده یا لغوشده راهبرد جدید نمی‌گیرد.");
    }
    const guard = await deriveTaskGuard(tx, userId, taskId);
    if (guard.openAttemptId) {
      // Wave #84 — «انباشت دادهٔ حقیقی»: an AUTO record (the factual ledger
      // row a real IN_PROGRESS start wrote) never blocks a deliberate
      // strategy choice. It is superseded HONESTLY — closed UNRESOLVED with
      // the note below (UNRESOLVED never counts as failure, so the caps and
      // the memory advice stay exactly as wave-#82/#83 pinned them). A
      // deliberate open attempt keeps the existing 409.
      const openRow = await tx.strategyAttempt.findFirst({
        where: { id: guard.openAttemptId, userId, taskId },
        select: { id: true, autoOpened: true },
      });
      if (openRow?.autoOpened) {
        await tx.strategyAttempt.update({
          where: { id: openRow.id },
          data: {
            endedAt: new Date(),
            outcome: "UNRESOLVED",
            resultNote:
              "ثبت خودکار شروع واقعی — با آغاز یک راهبرد آگاهانه بسته شد؛ نتیجهٔ آن جداگانه در تلاش جدید اندازه‌گیری می‌شود.",
          },
        });
      } else {
        throw new ApiError(
          409,
          "OPEN_ATTEMPT_EXISTS",
          "یک تلاش باز برای این وظیفه وجود دارد؛ اول نتیجهٔ آن را ثبت کنید."
        );
      }
    }
    if (guard.escalateReached) {
      throw new ApiError(
        409,
        "HUMAN_REVIEW_REQUIRED",
        guard.escalateReason === "STRATEGIES"
          ? `${guard.caps.strategies} راهبرد مستقل شکست خورده است — تصمیم برای ادامه با شماست (گزارش بررسی در صفحهٔ اجرا و یادگیری).`
          : `${guard.caps.totalAttempts} تلاش روی این وظیفه ثبت شده است — تصمیم برای ادامه با شماست.`
      );
    }
    if (guard.timeBudgetExhausted || guard.costBudgetExhausted) {
      throw new ApiError(
        409,
        "BUDGET_EXHAUSTED",
        guard.timeBudgetExhausted
          ? "سقف زمان تنظیم‌شده پر شده است — ادامهٔ کار یک تصمیم آگاهانه است، نه یک حلقهٔ خودکار."
          : "سقف هزینهٔ تنظیم‌شده پر شده است — ادامهٔ کار یک تصمیم آگاهانه است، نه یک حلقهٔ خودکار."
      );
    }
    // Per-strategy cap + reuse justification — against ALL-TIME failed
    // clusters of this task (a failed method is remembered task-wide).
    // Membership rule: the candidate matches when it is similar to ANY
    // member of a cluster — the same conservative rule the clusters are
    // built with (a reworded retry cannot slip between members).
    const matched = guard.failedClustersAllTime.find((c) =>
      c.attempts.some((m) => isSameStrategy(strategyTitle, m.strategyTitle))
    );
    if (matched && matched.attempts.length >= guard.caps.attemptsPerStrategy) {
      throw new ApiError(
        409,
        "STRATEGY_CAP_REACHED",
        `این راهبرد ${matched.attempts.length} بار شکست خورده است (سقف: ${guard.caps.attemptsPerStrategy}) — تغییر راهبرد الزامی است؛ تغییر نام یا پارامتر جزئی راهبرد جدید نیست.`
      );
    }
    const justification = clean(input.reuseJustification, 2000);
    if (matched && justification.length < 20) {
      throw new ApiError(
        400,
        "REUSE_JUSTIFICATION_REQUIRED",
        "این راهبرد قبلاً در همین وظیفه شکست خورده است؛ برای تکرارش باید نوشته باشید چه چیزی تغییر کرده (شرایط، ابزار یا فرضیه)."
      );
    }
    if (input.replacesAttemptId) {
      const replaced = await tx.strategyAttempt.findFirst({
        where: { id: input.replacesAttemptId, userId, taskId, outcome: "FAILED" },
        select: { id: true },
      });
      if (!replaced) {
        throw new ApiError(400, "REPLACES_ATTEMPT_INVALID", "تلاش جایگزین‌شده باید یک تلاش ناموفق همین وظیفه باشد.");
      }
    }
    const row = await tx.strategyAttempt.create({
      data: {
        userId,
        taskId,
        projectId: task.projectId,
        strategyTitle,
        strategyKey: strategyKey(strategyTitle),
        hypothesis: clean(input.hypothesis),
        approach: clean(input.approach),
        toolsUsed: clean(input.toolsUsed),
        replacesAttemptId: input.replacesAttemptId ?? null,
        reuseJustification: matched ? justification : null,
      },
      include: { task: { select: { title: true } } },
    });
    return { row, matchedSimilarFailed: Boolean(matched) };
  });
  await writeAudit({
    userId,
    action: "attempt.started",
    entity: "StrategyAttempt",
    entityId: created.row.id,
    meta: { taskId, matchedSimilarFailed: created.matchedSimilarFailed },
    ip,
  });
  const memory = await memoryForTask(userId, taskId);
  const guard = await deriveTaskGuard(db, userId, taskId);
  return { attempt: toDto(created.row), guard, memory };
}

export interface CloseAttemptInput {
  outcome: AttemptOutcome;
  minutesSpent: number;
  costSpent?: number;
  failureCategory?: string;
  failureReason?: string;
  failureEvidence?: string;
  failureConfidence?: string;
  failureTemporality?: string;
  successEvidence?: string;
  resultNote?: string;
  corrections?: string;
}

/**
 * Close an attempt with its REAL measured result. Recording reality is
 * always allowed — budgets block new attempts, never honest records.
 * SUCCEEDED without real evidence is refused (§7: «جلوگیری از ثبت نتیجه
 * موفقیت بدون شواهد معتبر»).
 */
export async function closeAttempt(
  userId: string,
  attemptId: string,
  input: CloseAttemptInput,
  ip?: string
): Promise<{ attempt: AttemptDto; guard: AttemptGuard }> {
  if (!(ATTEMPT_OUTCOMES as readonly string[]).includes(input.outcome)) {
    throw new ApiError(400, "INVALID_OUTCOME", "نتیجهٔ تلاش معتبر نیست.");
  }
  const minutes = Math.trunc(input.minutesSpent);
  if (!Number.isFinite(minutes) || minutes < 0 || minutes > 100_000) {
    throw new ApiError(400, "MINUTES_INVALID", "دقیقه‌های واقعی صرف‌شده را ثبت کنید (۰ تا ۱۰۰٬۰۰۰).");
  }
  const cost = input.costSpent === undefined || input.costSpent === null ? 0 : Math.trunc(input.costSpent);
  if (!Number.isFinite(cost) || cost < 0) {
    throw new ApiError(400, "COST_INVALID", "هزینه ثبت‌شده نامعتبر است.");
  }
  const outcome = input.outcome as AttemptOutcome;
  let failureCategory: FailureCategory | null = null;
  let failureReason: string | null = null;
  let failureEvidence: string | null = null;
  let failureConfidence: FailureConfidence | null = null;
  let failureTemporality: FailureTemporality | null = null;
  let successEvidence: string | null = null;
  let resultNote: string | null = null;

  if (outcome === "FAILED") {
    if (!(FAILURE_CATEGORIES as readonly string[]).includes(input.failureCategory ?? "")) {
      throw new ApiError(400, "FAILURE_CATEGORY_REQUIRED", "دستهٔ علت شکست از فهرست یازده‌گانه انتخاب شود.");
    }
    failureCategory = input.failureCategory as FailureCategory;
    failureReason = clean(input.failureReason, 2000);
    failureEvidence = clean(input.failureEvidence, 2000);
    if (failureReason.length < 10) {
      throw new ApiError(400, "FAILURE_REASON_REQUIRED", "علت شکست را حداقل با یک جمله توضیح دهید.");
    }
    if (failureEvidence.length < 3) {
      throw new ApiError(400, "FAILURE_EVIDENCE_REQUIRED", "شاهد شکست (خروجی، پیام خطا، بازخورد) ثبت شود.");
    }
    if (!(FAILURE_CONFIDENCES as readonly string[]).includes(input.failureConfidence ?? "")) {
      throw new ApiError(400, "FAILURE_CONFIDENCE_REQUIRED", "درجهٔ اطمینان تحلیل علت ثبت شود.");
    }
    failureConfidence = input.failureConfidence as FailureConfidence;
    if (!(FAILURE_TEMPORALITIES as readonly string[]).includes(input.failureTemporality ?? "")) {
      throw new ApiError(400, "FAILURE_TEMPORALITY_REQUIRED", "نوع شکست (قطعی/موقت/بیرونی/نامشخص) ثبت شود.");
    }
    failureTemporality = input.failureTemporality as FailureTemporality;
  } else if (outcome === "SUCCEEDED") {
    successEvidence = clean(input.successEvidence, 2000);
    if (successEvidence.length < 10) {
      throw new ApiError(400, "SUCCESS_EVIDENCE_REQUIRED", "موفقیت فقط با شواهد واقعی ثبت می‌شود — شاهد را بنویسید.");
    }
  } else {
    resultNote = clean(input.resultNote, 2000);
    if (resultNote.length < 10) {
      throw new ApiError(400, "RESULT_NOTE_REQUIRED", "برای نتیجهٔ ناقص/نامشخص، یادداشت نتیجهٔ واقعی لازم است.");
    }
  }

  const updated = await db.$transaction(async (tx) => {
    const attempt = await tx.strategyAttempt.findFirst({
      where: { id: attemptId, userId },
      include: { task: { select: { title: true } } },
    });
    if (!attempt) throw new ApiError(404, "ATTEMPT_NOT_FOUND", "تلاش یافت نشد.");
    if (attempt.outcome !== null) {
      throw new ApiError(409, "ALREADY_CLOSED", "این تلاش قبلاً بسته شده است — ثبت تکراری نتیجه ممکن نیست.");
    }
    return tx.strategyAttempt.update({
      where: { id: attempt.id },
      data: {
        endedAt: new Date(),
        outcome,
        failureCategory,
        failureReason,
        failureEvidence,
        failureConfidence,
        failureTemporality,
        successEvidence,
        resultNote,
        minutesSpent: minutes,
        costSpent: cost,
        corrections: clean(input.corrections),
      },
      include: { task: { select: { title: true } } },
    });
  });
  await writeAudit({
    userId,
    action: "attempt.closed",
    entity: "StrategyAttempt",
    entityId: updated.id,
    meta: { outcome, failureCategory, minutesSpent: minutes },
    ip,
  });
  const guard = await deriveTaskGuard(db, userId, updated.taskId);
  return { attempt: toDto(updated), guard };
}

/**
 * Data hygiene invariant (the pause-ledger pattern): an OPEN attempt never
 * outlives a closed task. Called INSIDE the completing/cancelling
 * transaction with the same tx. The note is honest: the task's own flow
 * closed the task; this attempt's outcome was never measured.
 */
export async function autoCloseForTask(tx: Tx, taskId: string): Promise<number> {
  const open = await tx.strategyAttempt.findMany({
    where: { taskId, outcome: null },
    select: { id: true },
  });
  if (open.length > 0) {
    await tx.strategyAttempt.updateMany({
      where: { taskId, outcome: null },
      data: {
        endedAt: new Date(),
        outcome: "UNRESOLVED",
        resultNote: "وظیفه از جریان واقعی خودش بسته شد؛ نتیجهٔ این تلاش اندازه‌گیری نشد.",
      },
    });
  }
  return open.length;
}

/**
 * Wave #84 — «استفادهٔ واقعی از «اجرا و یادگیری» برای انباشت دادهٔ حقیقی».
 * Called INSIDE the real task PATCH transaction when the task genuinely
 * moves INTO IN_PROGRESS: the execution now records ITSELF — one factual
 * ledger row per real start, so the strategy memory and the weekly learning
 * accumulate REAL work history without manual bookkeeping. Honesty guards:
 *  - one-OPEN invariant is kept (an existing open attempt is never duplicated);
 *  - the row is explicitly `autoOpened` — a factual record of real work,
 *    never a strategy CHOICE: no cap enforcement runs here (the caps govern
 *    deliberate starts, and recording reality is always allowed — the same
 *    rule closeAttempt lives by);
 *  - the fields say exactly what happened («ثبت خودکار شروع واقعی») — no
 *    invented hypothesis, no measured outcome (it stays OPEN until the real
 *    flow closes it via autoCloseForTask / a deliberate supersede);
 *  - task titles shorter than the manual-start floor are skipped honestly.
 * Returns true when a row was created.
 */
export async function ensureAutoOpenedAttempt(
  tx: Tx,
  userId: string,
  task: { id: string; projectId: string; title: string }
): Promise<boolean> {
  const open = await tx.strategyAttempt.findFirst({
    where: { taskId: task.id, userId, outcome: null },
    select: { id: true },
  });
  if (open) return false;
  const title = clean(task.title, 200);
  if (title.length < 3) return false;
  await tx.strategyAttempt.create({
    data: {
      userId,
      taskId: task.id,
      projectId: task.projectId,
      strategyTitle: title,
      strategyKey: strategyKey(title),
      hypothesis: "اجرای مستقیم طبق تعریف وظیفه — ثبت خودکار شروع واقعی",
      approach: "اجرای مستقیم وظیفه (ثبت خودکار از جریان واقعی وظیفه، بدون انتخاب راهبرد آگاهانه)",
      toolsUsed: "",
      autoOpened: true,
    },
  });
  return true;
}

export interface StrategyMemoryEntry {
  key: string;
  sampleTitle: string;
  failed: number;
  succeeded: number;
  partial: number;
  unresolved: number;
  sampleCount: number;
  /** Honest sample-size signal — a low-sample experience never reads as a law. */
  sampleWeight: "LOW_SAMPLE" | "SUFFICIENT";
  lastOutcome: AttemptOutcome | null;
  lastEndedAt: string | null;
  taskTitles: string[];
}

export interface MemoryReport {
  taskId: string;
  taskTitle: string;
  sameTask: AttemptDto[];
  sameProject: StrategyMemoryEntry[];
  similarTasks: StrategyMemoryEntry[];
  /** Advisory only — no entry here can ever block or mutate anything. */
  advice: {
    avoid: StrategyMemoryEntry[];
    prefer: StrategyMemoryEntry[];
    note: string;
  };
  advisory: true;
}

const MEMORY_TAKE = 300;

export async function memoryForTask(userId: string, taskId: string): Promise<MemoryReport> {
  const [sameTaskRows, otherRows] = await Promise.all([
    db.strategyAttempt.findMany({
      where: { userId, taskId },
      orderBy: { startedAt: "desc" },
      take: 50,
      include: { task: { select: { title: true } } },
    }),
    db.strategyAttempt.findMany({
      where: { userId, taskId: { not: taskId } },
      orderBy: { startedAt: "desc" },
      take: MEMORY_TAKE,
      include: { task: { select: { id: true, title: true, projectId: true } } },
    }),
  ]);
  const sameProject: StrategyMemoryEntry[] = [];
  const similarTasks: StrategyMemoryEntry[] = [];
  type BucketRow = {
    strategyTitle: string;
    strategyKey: string;
    outcome: string | null;
    endedAt: Date | null;
    startedAt: Date;
    task: { title: string };
  };
  const bucket = (list: BucketRow[], into: StrategyMemoryEntry[]) => {
    const byKey = new Map<string, StrategyMemoryEntry>();
    for (const row of list) {
      if (!row.outcome) continue;
      const key = row.strategyKey || strategyKey(row.strategyTitle);
      let entry = byKey.get(key);
      if (!entry) {
        entry = {
          key,
          sampleTitle: row.strategyTitle,
          failed: 0,
          succeeded: 0,
          partial: 0,
          unresolved: 0,
          sampleCount: 0,
          sampleWeight: "LOW_SAMPLE",
          lastOutcome: null,
          lastEndedAt: null,
          taskTitles: [],
        };
        byKey.set(key, entry);
      }
      if (entry.taskTitles.length < 3 && !entry.taskTitles.includes(row.task.title)) {
        entry.taskTitles.push(row.task.title);
      }
      entry.sampleCount += 1;
      if (row.outcome === "FAILED") entry.failed += 1;
      else if (row.outcome === "SUCCEEDED") entry.succeeded += 1;
      else if (row.outcome === "PARTIAL") entry.partial += 1;
      else entry.unresolved += 1;
      entry.lastOutcome = row.outcome as AttemptOutcome;
      entry.lastEndedAt = (row.endedAt ?? row.startedAt).toISOString();
    }
    for (const entry of byKey.values()) {
      entry.sampleWeight = entry.sampleCount >= 3 ? "SUFFICIENT" : "LOW_SAMPLE";
      into.push(entry);
    }
    into.sort((a, b) => b.sampleCount - a.sampleCount);
    return into.slice(0, 12);
  };
  const taskRow = await db.task.findFirst({ where: { id: taskId, userId }, select: { projectId: true, title: true } });
  if (!taskRow) throw new ApiError(404, "TASK_NOT_FOUND", "وظیفه یافت نشد.");
  const projectRows = otherRows.filter((r) => r.task.projectId === taskRow.projectId);
  const similarRows = otherRows.filter((r) => areSimilarTasks(r.task.title, taskRow.title));
  bucket(projectRows, sameProject);
  bucket(similarRows, similarTasks);
  // The ADVICE reads CHRONOLOGICAL similarity clusters over the closed rows
  // of all three scopes at once (same task + same project + similar tasks) —
  // the SAME membership rule and the SAME asc direction as the enforcement
  // clustering, so the advisory counts can never fragment by exact key or by
  // read order (a reworded variant of a 3× failed strategy aggregates into
  // one honest avoid entry).
  const adviceRows = [
    ...sameTaskRows,
    ...otherRows.filter(
      (r) => r.outcome && (r.task.projectId === taskRow.projectId || areSimilarTasks(r.task.title, taskRow.title))
    ),
  ]
    .filter((r) => r.outcome)
    .sort((a, b) => a.startedAt.getTime() - b.startedAt.getTime());
  const advisoryClusters: { titles: string[]; entry: StrategyMemoryEntry }[] = [];
  for (const row of adviceRows) {
    const existing = advisoryClusters.find((cluster) =>
      cluster.titles.some((t) => isSameStrategy(row.strategyTitle, t))
    );
    const taskTitle = row.task.title;
    if (!existing) {
      advisoryClusters.push({
        titles: [row.strategyTitle],
        entry: {
          key: row.strategyKey || strategyKey(row.strategyTitle),
          sampleTitle: row.strategyTitle,
          failed: row.outcome === "FAILED" ? 1 : 0,
          succeeded: row.outcome === "SUCCEEDED" ? 1 : 0,
          partial: row.outcome === "PARTIAL" ? 1 : 0,
          unresolved: row.outcome === "UNRESOLVED" ? 1 : 0,
          sampleCount: 1,
          sampleWeight: "LOW_SAMPLE",
          lastOutcome: row.outcome as AttemptOutcome,
          lastEndedAt: (row.endedAt ?? row.startedAt).toISOString(),
          taskTitles: [taskTitle],
        },
      });
    } else {
      existing.titles.push(row.strategyTitle);
      existing.entry.failed += row.outcome === "FAILED" ? 1 : 0;
      existing.entry.succeeded += row.outcome === "SUCCEEDED" ? 1 : 0;
      existing.entry.partial += row.outcome === "PARTIAL" ? 1 : 0;
      existing.entry.unresolved += row.outcome === "UNRESOLVED" ? 1 : 0;
      existing.entry.sampleCount += 1;
      if (!existing.entry.taskTitles.includes(taskTitle) && existing.entry.taskTitles.length < 3) {
        existing.entry.taskTitles.push(taskTitle);
      }
      existing.entry.lastOutcome = row.outcome as AttemptOutcome;
      existing.entry.lastEndedAt = (row.endedAt ?? row.startedAt).toISOString();
      existing.entry.sampleWeight = existing.entry.sampleCount >= 3 ? "SUFFICIENT" : "LOW_SAMPLE";
    }
  }
  const advisoryList = advisoryClusters.map((c) => c.entry);

  return {
    taskId,
    taskTitle: taskRow.title,
    sameTask: sameTaskRows.map(toDto),
    sameProject,
    similarTasks,
    advice: {
      avoid: advisoryList
        .filter((e) => e.failed >= 2 && e.succeeded === 0)
        .sort((a, b) => b.failed - a.failed)
        .slice(0, 3),
      prefer: advisoryList
        .filter((e) => e.succeeded >= 1 && e.failed === 0)
        .sort((a, b) => b.succeeded - a.succeeded)
        .slice(0, 3),
      note: "حافظه مشورتی است — تعداد نمونه و شرایط را بسنجید؛ هیچ تجربه‌ای قانون قطعی نیست.",
    },
    advisory: true,
  };
}

const LIST_TAKE = 20;

export interface TaskMemoryAdvice {
  taskId: string;
  avoid: StrategyMemoryEntry[];
  prefer: StrategyMemoryEntry[];
  /** Advisory only — no entry here can ever block or mutate anything. */
  advisory: true;
}

/**
 * Wave #83 — the DAILY-PLAN pre-selection memory: the same advisory rule as
 * memoryForTask (chronological MEMBERSHIP clusters, avoid = failed ≥2 with
 * zero successes, prefer = succeeded ≥1 with zero failures, honest sample
 * labels), applied to MANY tasks in ONE bounded read — so the plan response
 * can carry real experience chips without N×heavy queries on the hot GET.
 * A task with no closed ledger rows simply gets NO entry (absence = the
 * honest "no history yet", never a fabricated suggestion).
 */
export async function memoryAdviceForTasks(
  userId: string,
  taskIds: string[]
): Promise<Map<string, TaskMemoryAdvice>> {
  const ids = Array.from(new Set(taskIds.filter(Boolean))).slice(0, 20);
  const out = new Map<string, TaskMemoryAdvice>();
  if (ids.length === 0) return out;
  const rows = await db.strategyAttempt.findMany({
    where: { userId, taskId: { in: ids }, outcome: { not: null } },
    orderBy: { startedAt: "asc" },
    take: 500,
  });
  const byTask = new Map<string, typeof rows>();
  for (const row of rows) {
    const list = byTask.get(row.taskId) ?? [];
    list.push(row);
    byTask.set(row.taskId, list);
  }
  for (const [taskId, taskRows] of byTask) {
    // The SAME membership rule and asc direction as the enforcement and
    // advisory clustering: a reworded retry aggregates, never fragments.
    const clusters: { titles: string[]; entry: StrategyMemoryEntry }[] = [];
    for (const row of taskRows) {
      if (!row.outcome) continue;
      const existing = clusters.find((c) =>
        c.titles.some((t) => isSameStrategy(row.strategyTitle, t))
      );
      if (existing) {
        existing.titles.push(row.strategyTitle);
        existing.entry.failed += row.outcome === "FAILED" ? 1 : 0;
        existing.entry.succeeded += row.outcome === "SUCCEEDED" ? 1 : 0;
        existing.entry.partial += row.outcome === "PARTIAL" ? 1 : 0;
        existing.entry.unresolved += row.outcome === "UNRESOLVED" ? 1 : 0;
        existing.entry.sampleCount += 1;
        existing.entry.lastOutcome = row.outcome as AttemptOutcome;
        existing.entry.lastEndedAt = (row.endedAt ?? row.startedAt).toISOString();
        existing.entry.sampleWeight =
          existing.entry.sampleCount >= 3 ? "SUFFICIENT" : "LOW_SAMPLE";
      } else {
        clusters.push({
          titles: [row.strategyTitle],
          entry: {
            key: row.strategyKey || strategyKey(row.strategyTitle),
            sampleTitle: row.strategyTitle,
            failed: row.outcome === "FAILED" ? 1 : 0,
            succeeded: row.outcome === "SUCCEEDED" ? 1 : 0,
            partial: row.outcome === "PARTIAL" ? 1 : 0,
            unresolved: row.outcome === "UNRESOLVED" ? 1 : 0,
            sampleCount: 1,
            sampleWeight: "LOW_SAMPLE",
            lastOutcome: row.outcome as AttemptOutcome,
            lastEndedAt: (row.endedAt ?? row.startedAt).toISOString(),
            taskTitles: [],
          },
        });
      }
    }
    const advisoryList = clusters.map((c) => c.entry);
    const avoid = advisoryList
      .filter((e) => e.failed >= 2 && e.succeeded === 0)
      .sort((a, b) => b.failed - a.failed)
      .slice(0, 3);
    const prefer = advisoryList
      .filter((e) => e.succeeded >= 1 && e.failed === 0)
      .sort((a, b) => b.succeeded - a.succeeded)
      .slice(0, 3);
    if (avoid.length === 0 && prefer.length === 0) continue;
    out.set(taskId, { taskId, avoid, prefer, advisory: true });
  }
  return out;
}

export interface AttemptListDto {
  records: AttemptDto[];
  openCount: number;
  page: number;
  pageSize: number;
  hasMore: boolean;
}

export async function listAttempts(
  userId: string,
  filter: { taskId?: string; projectId?: string; outcome?: string; open?: boolean; page?: number } = {}
): Promise<AttemptListDto> {
  const page = Math.max(1, Math.floor(filter.page ?? 1));
  const where = {
    userId,
    ...(filter.taskId ? { taskId: filter.taskId } : {}),
    ...(filter.projectId ? { projectId: filter.projectId } : {}),
    ...(filter.outcome && (ATTEMPT_OUTCOMES as readonly string[]).includes(filter.outcome)
      ? { outcome: filter.outcome }
      : {}),
    ...(filter.open ? { outcome: null } : {}),
  };
  const [rows, total, openCount] = await Promise.all([
    db.strategyAttempt.findMany({
      where,
      orderBy: { startedAt: "desc" },
      skip: (page - 1) * LIST_TAKE,
      take: LIST_TAKE,
      include: { task: { select: { title: true } } },
    }),
    db.strategyAttempt.count({ where }),
    db.strategyAttempt.count({ where: { userId, outcome: null } }),
  ]);
  return {
    records: rows.map(toDto),
    openCount,
    page,
    pageSize: LIST_TAKE,
    hasMore: page * LIST_TAKE < total,
  };
}

export interface EscalatedTaskReport {
  taskId: string;
  taskTitle: string;
  failedStrategyClusters: { sampleTitle: string; failed: number; categories: (FailureCategory | null)[] }[];
  totalAttemptsSinceDecision: number;
  spentMinutes: number;
  spentCost: number;
  caps: AdaptiveCaps;
  escalateReason: "STRATEGIES" | "TOTAL_ATTEMPTS" | null;
  lastDecisionAt: string | null;
}

export interface AdaptiveSummary {
  caps: AdaptiveCaps;
  totalAttempts: number;
  openAttempts: number;
  byOutcome: Record<AttemptOutcome, number>;
  strategiesTried: number;
  succeededStrategies: number;
  failedStrategies: number;
  spentMinutes: number;
  spentCost: number;
  topFailureCategories: { category: FailureCategory; count: number }[];
  escalatedTasks: EscalatedTaskReport[];
  recentAttempts: AttemptDto[];
}

const SUMMARY_TAKE = 500;

export async function adaptiveSummary(userId: string): Promise<AdaptiveSummary> {
  const caps = await getAdaptiveCaps(userId);
  const [attempts, recentRows, openCount] = await Promise.all([
    db.strategyAttempt.findMany({
      where: { userId },
      orderBy: { startedAt: "desc" },
      take: SUMMARY_TAKE,
    }),
    db.strategyAttempt.findMany({
      where: { userId },
      orderBy: { startedAt: "desc" },
      take: 10,
      include: { task: { select: { title: true } } },
    }),
    db.strategyAttempt.count({ where: { userId, outcome: null } }),
  ]);
  const byOutcome: Record<AttemptOutcome, number> = { SUCCEEDED: 0, PARTIAL: 0, UNRESOLVED: 0, FAILED: 0 };
  const keysWithSuccess = new Set<string>();
  const keysWithFailure = new Set<string>();
  const keysTried = new Set<string>();
  const failureCategories = new Map<string, number>();
  let spentMinutes = 0;
  let spentCost = 0;
  for (const a of attempts) {
    const key = a.strategyKey || strategyKey(a.strategyTitle);
    keysTried.add(key);
    if (a.outcome) byOutcome[a.outcome as AttemptOutcome] += 1;
    if (a.outcome === "SUCCEEDED") keysWithSuccess.add(key);
    if (a.outcome === "FAILED") {
      keysWithFailure.add(key);
      if (a.failureCategory) failureCategories.set(a.failureCategory, (failureCategories.get(a.failureCategory) ?? 0) + 1);
    }
    spentMinutes += a.minutesSpent ?? 0;
    spentCost += a.costSpent ?? 0;
  }
  // Escalated tasks — tasks with FAILED attempts whose derived guard says the
  // human-review line is crossed. Bounded reads, honest zeros otherwise.
  const failedRows = attempts.filter((a) => a.outcome === "FAILED");
  const taskIds = Array.from(new Set(failedRows.map((a) => a.taskId))).slice(0, 20);
  const [taskRows, decisions] = await Promise.all([
    taskIds.length
      ? db.task.findMany({ where: { userId, id: { in: taskIds } }, select: { id: true, title: true, status: true } })
      : Promise.resolve([]),
    taskIds.length
      ? db.adaptiveReviewDecision.findMany({
          where: { userId, taskId: { in: taskIds } },
          orderBy: { createdAt: "desc" },
          take: 100,
        })
      : Promise.resolve([]),
  ]);
  const escalatedTasks: EscalatedTaskReport[] = [];
  for (const taskId of taskIds) {
    const taskRow = taskRows.find((t) => t.id === taskId);
    if (!taskRow) continue;
    const guard = await deriveTaskGuard(db, userId, taskId);
    if (!guard.escalateReached) continue;
    escalatedTasks.push({
      taskId,
      taskTitle: taskRow.title,
      failedStrategyClusters: guard.failedClustersSinceDecision.map((c) => ({
        sampleTitle: c.sampleTitle,
        failed: c.attempts.length,
        categories: c.attempts.map((a) => (a.failureCategory as FailureCategory | null) ?? null),
      })),
      totalAttemptsSinceDecision: guard.totalAttemptsSinceDecision,
      spentMinutes: guard.spentMinutesAllTime,
      spentCost: guard.spentCostAllTime,
      caps: guard.caps,
      escalateReason: guard.escalateReason,
      lastDecisionAt: guard.lastDecisionAt,
    });
    if (escalatedTasks.length >= 10) break;
  }
  return {
    caps,
    totalAttempts: attempts.length,
    openAttempts: openCount,
    byOutcome,
    strategiesTried: keysTried.size,
    succeededStrategies: Array.from(keysWithSuccess).filter((k) => !keysWithFailure.has(k)).length,
    failedStrategies: Array.from(keysWithFailure).filter((k) => !keysWithSuccess.has(k)).length,
    spentMinutes,
    spentCost,
    topFailureCategories: Array.from(failureCategories.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([category, count]) => ({ category: category as FailureCategory, count })),
    escalatedTasks,
    recentAttempts: recentRows.map(toDto),
  };
}

export interface ReviewDecisionDto {
  id: string;
  taskId: string;
  taskTitle: string;
  decision: ReviewDecision;
  reason: string;
  snapshot: string;
  createdAt: string;
}

/**
 * The explicit human answer to an escalation. The decision NEVER mutates the
 * task or the goal — RESCOPE/PAUSE/CONCLUDE are records; the user then acts
 * through the real flows. CONTINUE_NEW_ROUND opens a fresh attempt window
 * (the derived guard counts only what happens after this decision).
 */
export async function decideReview(
  userId: string,
  taskId: string,
  input: { decision: string; reason: string },
  ip?: string
): Promise<ReviewDecisionDto> {
  if (!(REVIEW_DECISIONS as readonly string[]).includes(input.decision)) {
    throw new ApiError(400, "INVALID_DECISION", "نوع تصمیم معتبر نیست.");
  }
  const reason = clean(input.reason, 2000);
  if (reason.length < 10) {
    throw new ApiError(400, "DECISION_REASON_REQUIRED", "تصمیم بدون دلیل ثبت نمی‌شود — دلیل را بنویسید.");
  }
  const created = await db.$transaction(async (tx) => {
    const task = await tx.task.findFirst({ where: { id: taskId, userId }, select: { id: true, title: true, projectId: true } });
    if (!task) throw new ApiError(404, "TASK_NOT_FOUND", "وظیفه یافت نشد.");
    const guard = await deriveTaskGuard(tx, userId, taskId);
    return tx.adaptiveReviewDecision.create({
      data: {
        userId,
        taskId,
        projectId: task.projectId,
        decision: input.decision,
        reason,
        snapshot: JSON.stringify({
          failedStrategies: guard.failedClustersSinceDecision.length,
          totalAttempts: guard.totalAttemptsSinceDecision,
          spentMinutes: guard.spentMinutesAllTime,
          spentCost: guard.spentCostAllTime,
          escalateReason: guard.escalateReason,
        }),
      },
      include: { task: { select: { title: true } } },
    });
  });
  await writeAudit({
    userId,
    action: "adaptive.review",
    entity: "AdaptiveReviewDecision",
    entityId: created.id,
    meta: { taskId, decision: input.decision },
    ip,
  });
  return {
    id: created.id,
    taskId: created.taskId,
    taskTitle: (created as unknown as { task: { title: string } }).task.title,
    decision: created.decision as ReviewDecision,
    reason: created.reason,
    snapshot: created.snapshot,
    createdAt: created.createdAt.toISOString(),
  };
}

export { tokens as strategyTokens, toDto as toAttemptDto };

// ─────────────────────────────────────────────────────────────────────────────
// Wave #83 — «چرخهٔ بستهٔ اجرا و یادگیری»: the weekly-review learning section.
// One honest read of the REAL ledger for one Iranian week (Saturday-start):
// what was tried, what actually happened, which human decisions were
// recorded, and which escalations are still OPEN and waiting for the user.
// Advisory:true — a summary can never mutate anything; every zero here is a
// REAL zero, every window is bounded, and no number is ever invented.
// ─────────────────────────────────────────────────────────────────────────────

export interface WeeklyStrategyEntry {
  key: string;
  sampleTitle: string;
  failed: number;
  succeeded: number;
  partial: number;
  unresolved: number;
  sampleCount: number;
  sampleWeight: "LOW_SAMPLE" | "SUFFICIENT";
  lastOutcome: AttemptOutcome | null;
  taskTitles: string[];
}

export interface WeeklyLearningReport {
  weekStart: string;
  weekEnd: string;
  /** Real ledger counts for the week window ([weekStart, weekEnd) in the user's tz). */
  attemptsThisWeek: {
    total: number;
    /** Wave #84 — how many of the week's attempts were the factual auto
     *  records of real IN_PROGRESS starts (a subset of total, honest 0). */
    autoOpened: number;
    byOutcome: Record<AttemptOutcome, number>;
    topFailureCategories: { category: FailureCategory; count: number }[];
    spentMinutes: number;
    spentCost: number;
  };
  strategiesThisWeek: WeeklyStrategyEntry[];
  decisionsThisWeek: {
    id: string;
    taskId: string;
    taskTitle: string;
    decision: ReviewDecision;
    reason: string;
    createdAt: string;
  }[];
  openEscalations: {
    taskId: string;
    taskTitle: string;
    escalateReason: "STRATEGIES" | "TOTAL_ATTEMPTS" | null;
    failedStrategyClusters: { sampleTitle: string; failed: number }[];
    totalAttemptsSinceDecision: number;
    staleForHours: number | null;
  }[];
  advisory: true;
}

const WEEKLY_TAKE = 500;

export async function weeklyLearning(
  userId: string,
  weekStartInput?: string
): Promise<WeeklyLearningReport> {
  const tzRow = await db.userSettings.findUnique({ where: { userId }, select: { timezone: true } });
  const tz = tzRow?.timezone || "Asia/Tehran";
  const today = dayStringInTz(new Date(), tz);
  const weekStart =
    weekStartInput && isValidDayString(weekStartInput)
      ? weekStartString(weekStartInput)
      : weekStartString(today);
  const weekStartDate = startOfDayInTz(tz, weekStart);
  const weekEndDate = new Date(weekStartDate.getTime() + 7 * 86_400_000);

  const [attemptRows, decisionRows] = await Promise.all([
    db.strategyAttempt.findMany({
      where: { userId, startedAt: { gte: weekStartDate, lt: weekEndDate } },
      orderBy: { startedAt: "asc" },
      take: WEEKLY_TAKE,
      include: { task: { select: { title: true } } },
    }),
    db.adaptiveReviewDecision.findMany({
      where: { userId, createdAt: { gte: weekStartDate, lt: weekEndDate } },
      orderBy: { createdAt: "desc" },
      take: 100,
      include: { task: { select: { title: true } } },
    }),
  ]);

  const byOutcome: Record<AttemptOutcome, number> = { SUCCEEDED: 0, PARTIAL: 0, UNRESOLVED: 0, FAILED: 0 };
  const failureCategories = new Map<string, number>();
  let spentMinutes = 0;
  let spentCost = 0;
  const strategyClusters: { titles: string[]; entry: WeeklyStrategyEntry }[] = [];
  for (const row of attemptRows) {
    if (row.outcome) byOutcome[row.outcome as AttemptOutcome] += 1;
    if (row.outcome === "FAILED" && row.failureCategory) {
      failureCategories.set(row.failureCategory, (failureCategories.get(row.failureCategory) ?? 0) + 1);
    }
    spentMinutes += row.minutesSpent ?? 0;
    spentCost += row.costSpent ?? 0;
    // Membership clusters — the SAME rule as the memory engine: a reworded
    // variant of a tried strategy aggregates into one honest entry.
    const existing = strategyClusters.find((c) =>
      c.titles.some((t) => isSameStrategy(row.strategyTitle, t))
    );
    const taskTitle = row.task.title;
    if (existing) {
      existing.titles.push(row.strategyTitle);
      existing.entry.failed += row.outcome === "FAILED" ? 1 : 0;
      existing.entry.succeeded += row.outcome === "SUCCEEDED" ? 1 : 0;
      existing.entry.partial += row.outcome === "PARTIAL" ? 1 : 0;
      existing.entry.unresolved += row.outcome === "UNRESOLVED" ? 1 : 0;
      existing.entry.sampleCount += 1;
      if (!existing.entry.taskTitles.includes(taskTitle) && existing.entry.taskTitles.length < 3) {
        existing.entry.taskTitles.push(taskTitle);
      }
      existing.entry.lastOutcome = (row.outcome as AttemptOutcome) ?? existing.entry.lastOutcome;
      existing.entry.sampleWeight =
        existing.entry.sampleCount >= 3 ? "SUFFICIENT" : "LOW_SAMPLE";
    } else {
      strategyClusters.push({
        titles: [row.strategyTitle],
        entry: {
          key: row.strategyKey || strategyKey(row.strategyTitle),
          sampleTitle: row.strategyTitle,
          failed: row.outcome === "FAILED" ? 1 : 0,
          succeeded: row.outcome === "SUCCEEDED" ? 1 : 0,
          partial: row.outcome === "PARTIAL" ? 1 : 0,
          unresolved: row.outcome === "UNRESOLVED" ? 1 : 0,
          sampleCount: 1,
          sampleWeight: "LOW_SAMPLE",
          lastOutcome: (row.outcome as AttemptOutcome | null) ?? null,
          taskTitles: [taskTitle],
        },
      });
    }
  }

  // Open escalations — the SAME derived rule as /api/adaptive (no stored
  // flag): tasks with FAILED attempts whose guard crossed the line and no
  // fresh decision re-opened the window. staleForHours = how long the
  // decision has been pending (null = crossed within the last hour).
  const failedRows = attemptRows.filter((a) => a.outcome === "FAILED");
  const taskIds = Array.from(new Set(failedRows.map((a) => a.taskId))).slice(0, 20);
  const taskRows = taskIds.length
    ? await db.task.findMany({ where: { userId, id: { in: taskIds } }, select: { id: true, title: true } })
    : [];
  const openEscalations: WeeklyLearningReport["openEscalations"] = [];
  for (const taskId of taskIds) {
    const taskRow = taskRows.find((t) => t.id === taskId);
    if (!taskRow) continue;
    const guard = await deriveTaskGuard(db, userId, taskId);
    if (!guard.escalateReached) continue;
    const windowRows = guard.lastDecisionAt ? guard.failedClustersSinceDecision : guard.failedClustersAllTime;
    const stamps = windowRows.flatMap((c) =>
      c.attempts.map((a) => (a.endedAt && a.endedAt.getTime() > 0 ? a.endedAt.getTime() : Date.now()))
    );
    const staleForHours =
      stamps.length > 0
        ? Math.max(1, Math.floor((Date.now() - Math.min(...stamps)) / 3_600_000))
        : null;
    openEscalations.push({
      taskId,
      taskTitle: taskRow.title,
      escalateReason: guard.escalateReason,
      failedStrategyClusters: guard.failedClustersSinceDecision.map((c) => ({
        sampleTitle: c.sampleTitle,
        failed: c.attempts.length,
      })),
      totalAttemptsSinceDecision: guard.totalAttemptsSinceDecision,
      staleForHours,
    });
    if (openEscalations.length >= 10) break;
  }

  return {
    weekStart,
    weekEnd: addDaysIso(weekStart, 7),
    attemptsThisWeek: {
      total: attemptRows.length,
      autoOpened: attemptRows.filter((r) => r.autoOpened).length,
      byOutcome,
      topFailureCategories: Array.from(failureCategories.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 3)
        .map(([category, count]) => ({ category: category as FailureCategory, count })),
      spentMinutes,
      spentCost,
    },
    strategiesThisWeek: strategyClusters.map((c) => c.entry),
    decisionsThisWeek: decisionRows.map((d) => ({
      id: d.id,
      taskId: d.taskId,
      taskTitle: d.task.title,
      decision: d.decision as ReviewDecision,
      reason: d.reason,
      createdAt: d.createdAt.toISOString(),
    })),
    openEscalations,
    advisory: true,
  };
}

function addDaysIso(day: string, days: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
