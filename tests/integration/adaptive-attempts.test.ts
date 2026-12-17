/**
 * Integration — wave #82: «Adaptive Persistence & Strategy Memory» — the two
 * engines against the REAL database, mapped one-to-one to the mandate's 12
 * mandatory acceptance scenarios:
 *
 *   1. a first failure records its cause AND its result (with evidence +
 *      confidence — a guess is never presented as certainty).
 *   2. three failures with ONE strategy stop that strategy (hard 409).
 *   3. the system suggests a genuinely DIFFERENT strategy (advisory memory).
 *   4. a rename or a parameter tweak does NOT bypass the per-strategy cap.
 *   5. a strategy failure NEVER deletes/fails/cancels the task or project.
 *   6. memory retrieves related experience for a SIMILAR task.
 *   7. an uncertain experience never becomes a hard rule (UNRESOLVED never
 *      counts as failure; memory is advisory with sample-size labels).
 *   8. changing the goal requires the USER — the engine never mutates the
 *      task; escalation blocks new attempts until the human decides.
 *   9. an exhausted resource cap stops new attempts (backend-enforced).
 *  10. the user can view ALL records and decision reasons.
 *  11. success is recorded ONLY with real evidence.
 *  12. retries stay consistent (double-close 409, one open attempt,
 *      auto-close on task completion, guard derived — never stored drift).
 *
 * Source pins: the attempt engine contains ZERO task mutations (the real
 * completion flow keeps its own law), and the completion/cancel paths close
 * OPEN attempts inside their transactions.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { db } from "@/lib/db";
import { ApiError } from "@/lib/api/api-error";
import { hashPassword } from "@/lib/auth/password";
import {
  adaptiveSummary,
  closeAttempt,
  decideReview,
  deriveTaskGuard,
  listAttempts,
  memoryForTask,
  startAttempt,
} from "@/modules/execution/attempts";
import { completeTask } from "@/modules/execution/tasks";
import { clusterFailedStrategies } from "@/modules/execution/attempts";

const ROOT = resolve(__dirname, "../..");

let A: { id: string };
let B: { id: string };

beforeAll(async () => {
  const stamp = Date.now();
  A = await db.user.create({
    data: {
      email: `adaptive-a-${stamp}@test.local`,
      name: "Adaptive User A",
      passwordHash: await hashPassword(`adaptive-pass-${stamp}a1`),
    },
  });
  B = await db.user.create({
    data: {
      email: `adaptive-b-${stamp}@test.local`,
      name: "Adaptive User B",
      passwordHash: await hashPassword(`adaptive-pass-${stamp}b1`),
    },
  });
});

async function makeTask(userId: string, title: string, status = "TODO") {
  const project = await db.project.create({
    data: { userId, title: `پروژهٔ ${title}`, role: "MAIN", status: "ACTIVE" },
  });
  return db.task.create({
    data: {
      userId,
      projectId: project.id,
      title,
      status,
      estimatedMinutes: 30,
      acceptanceCriteria: "معیار پذیرش واقعی وظیفه",
    },
  });
}

const JUSTIFICATION = "شرایط عوض شد: ابزار تازه نصب شد و فرضیهٔ قبلی با دادهٔ واقعی به‌روزرسانی شد.";

const FAILED_CLOSE = {
  outcome: "FAILED" as const,
  minutesSpent: 30,
  failureCategory: "TECHNICAL" as const,
  failureReason: "سرویس پیامک نرخ ارسال را محدود کرد و ارسال گروهی ممکن نشد",
  failureEvidence: "پیام خطای 429 از سرویس پیامک در سه اجرای متوالی",
  failureConfidence: "MEDIUM" as const,
  failureTemporality: "EXTERNAL_LIMITATION" as const,
};

describe("Adaptive Persistence & Strategy Memory — the 12 mandatory acceptance scenarios (real DB)", () => {
  it("(1) a first failure records cause + result with evidence and confidence — and refuses an incomplete analysis", async () => {
    const task = await makeTask(A.id, "دریافت اولین مشتری");
    const started = await startAttempt(A.id, task.id, {
      strategyTitle: "فروش با تماس تلفنی",
      hypothesis: "ده تماس، یک مشتری",
    });
    expect(started.attempt.outcome).toBeNull();
    expect(started.memory.advisory).toBe(true);
    // An incomplete failure analysis is refused — no causeless failure.
    await expect(
      closeAttempt(A.id, started.attempt.id, { outcome: "FAILED", minutesSpent: 30 })
    ).rejects.toMatchObject({ status: 400, code: "FAILURE_CATEGORY_REQUIRED" } as ApiError);
    const closed = await closeAttempt(A.id, started.attempt.id, FAILED_CLOSE);
    expect(closed.attempt.outcome).toBe("FAILED");
    expect(closed.attempt.failureCategory).toBe("TECHNICAL");
    expect(closed.attempt.failureEvidence).toBeTruthy();
    expect(closed.attempt.failureConfidence).toBe("MEDIUM");
    expect(closed.attempt.minutesSpent).toBe(30);
    // Ownership: B can neither close nor even see A's attempt.
    await expect(closeAttempt(B.id, started.attempt.id, FAILED_CLOSE)).rejects.toMatchObject({
      status: 404,
    } as ApiError);
  });

  it("(2)+(4) three failures with one strategy stop it — and a rename or parameter tweak cannot dodge the cap", async () => {
    const task = await makeTask(A.id, "افزایش بازدید فروشگاه");
    const strategy = "تبلیغات اینستاگرام با محتوای ویدیویی";
    // Failure 1 — then the reuse-justification gate shows itself BEFORE the cap:
    // re-attempting a failed (still under-cap) strategy demands a stated reason.
    const first = await startAttempt(A.id, task.id, { strategyTitle: strategy });
    await closeAttempt(A.id, first.attempt.id, {
      ...FAILED_CLOSE,
      minutesSpent: 20,
      failureCategory: "WRONG_ASSUMPTION" as const,
      failureReason: "اجرای شمارهٔ ۱: نرخ تبدیل واقعی صفر بود و فرضیهٔ مخاطب رد شد",
    });
    await expect(
      startAttempt(A.id, task.id, { strategyTitle: "تبلیغات اینستاگرام با محتوای ویدیویی کوتاه" })
    ).rejects.toMatchObject({ status: 400, code: "REUSE_JUSTIFICATION_REQUIRED" } as ApiError);
    // Failures 2 & 3 — allowed WITH the mandated justification (conditions changed).
    for (let i = 2; i <= 3; i += 1) {
      const started = await startAttempt(A.id, task.id, {
        strategyTitle: `${strategy} نسخهٔ ${i}`,
        reuseJustification: JUSTIFICATION,
      });
      await closeAttempt(A.id, started.attempt.id, {
        ...FAILED_CLOSE,
        minutesSpent: 20,
        failureCategory: "WRONG_ASSUMPTION" as const,
        failureReason: `اجرای شمارهٔ ${i}: نرخ تبدیل واقعی صفر بود و فرضیهٔ مخاطب رد شد`,
      });
    }
    // Fourth attempt — even a renamed/tweaked title is the same failed strategy: hard 409.
    await expect(
      startAttempt(A.id, task.id, {
        strategyTitle: "تبلیغات اینستاگرام با محتوای ویدیویی کوتاه",
        reuseJustification: JUSTIFICATION,
      })
    ).rejects.toMatchObject({ status: 409, code: "STRATEGY_CAP_REACHED" } as ApiError);
    // A genuinely different approach is still allowed — the METHOD stops, not the pursuit.
    const other = await startAttempt(A.id, task.id, { strategyTitle: "همکاری با اینفلوئنسر حوزهٔ خرید" });
    expect(other.attempt.outcome).toBeNull();
    await closeAttempt(A.id, other.attempt.id, {
      outcome: "UNRESOLVED" as const,
      minutesSpent: 10,
      resultNote: "اجرای اول هنوز به نتیجهٔ قابل داوری نرسید",
    });
  });

  it("(3)+(6) memory retrieves real experience and suggests genuinely different strategies (advisory)", async () => {
    const task = await makeTask(A.id, "جذب مشتری برای فروشگاه");
    // Two failures of ONE strategy in this task → it belongs in avoid.
    const first = await startAttempt(A.id, task.id, { strategyTitle: "تبلیغات اینستاگرام" });
    await closeAttempt(A.id, first.attempt.id, {
      ...FAILED_CLOSE,
      minutesSpent: 10,
      failureCategory: "PLANNING_ERROR" as const,
      failureReason: "تبلیغات اینستاگرام: مخاطب درست هدف‌گیری نشد و بازگشت سرمایه صفر بود",
    });
    const second = await startAttempt(A.id, task.id, {
      strategyTitle: "تبلیغات اینستاگرام استوری",
      reuseJustification: JUSTIFICATION,
    });
    await closeAttempt(A.id, second.attempt.id, {
      ...FAILED_CLOSE,
      minutesSpent: 10,
      failureCategory: "PLANNING_ERROR" as const,
      failureReason: "اجرای دوم استوری: باز هم مخاطب نامناسب و بازگشت سرمایه صفر",
    });
    const third = await startAttempt(A.id, task.id, { strategyTitle: "تبلیغات کوهنوردی محلی" });
    await closeAttempt(A.id, third.attempt.id, {
      ...FAILED_CLOSE,
      minutesSpent: 10,
      failureCategory: "RESOURCE_MISSING" as const,
      failureReason: "تبلیغات کوهنوردی محلی: بودجهٔ چاپ و نصب فراهم نشد",
    });
    const similar = await makeTask(A.id, "جذب مشتری برای فروشگاه آنلاین");
    const win = await startAttempt(A.id, similar.id, { strategyTitle: "همکاری با اینفلوئنسر حوزهٔ خرید" });
    await closeAttempt(A.id, win.attempt.id, {
      outcome: "SUCCEEDED" as const,
      minutesSpent: 45,
      successEvidence: "سه پیش‌ثبت‌نام واقعی از طریق داستان اینفلوئنسر ثبت شد",
    });
    const memory = await memoryForTask(A.id, task.id);
    expect(memory.advisory).toBe(true);
    // Similar-task retrieval: the successful strategy of the similar task arrives with real counts.
    const prefer = memory.advice.prefer.find((e) => e.sampleTitle.includes("اینفلوئنسر"));
    expect(prefer).toBeDefined();
    expect(prefer!.succeeded).toBe(1);
    expect(prefer!.failed).toBe(0);
    // The task's own repeated failures (2×) land in avoid — merged across scopes.
    const avoid = memory.advice.avoid.find((e) => e.sampleTitle.includes("اینستاگرام"));
    expect(avoid).toBeDefined();
    expect(avoid!.failed).toBe(2);
    expect(avoid!.succeeded).toBe(0);
    // Every entry carries the honest sample-size signal.
    for (const entry of [...memory.similarTasks, ...memory.sameProject]) {
      expect(["LOW_SAMPLE", "SUFFICIENT"]).toContain(entry.sampleWeight);
    }
  });

  it("(5)+(8) escalation NEVER touches the task or the goal — only the human decision re-opens the window", async () => {
    const task = await makeTask(A.id, "فروش اولین محصول");
    const before = await db.task.findUniqueOrThrow({ where: { id: task.id } });
    const strategies = ["فروش در بازار محلی", "فروش آنلاین با سایت", "فروش با نمایندهٔ رسمی"];
    for (const strategy of strategies) {
      const started = await startAttempt(A.id, task.id, { strategyTitle: strategy });
      await closeAttempt(A.id, started.attempt.id, {
        ...FAILED_CLOSE,
        minutesSpent: 15,
        failureCategory: "RESOURCE_MISSING" as const,
        failureReason: `${strategy}: بودجهٔ اجرا فراهم نشد و اجرا نیمه‌کاره ماند`,
      });
    }
    const guard = await deriveTaskGuard(db, A.id, task.id);
    expect(guard.escalateReached).toBe(true);
    expect(guard.escalateReason).toBe("STRATEGIES");
    expect(guard.failedClustersSinceDecision.length).toBe(3);
    // New attempts are refused — the engine STOPS and waits for the human.
    await expect(
      startAttempt(A.id, task.id, { strategyTitle: "فروش با همکاری شهرداری" })
    ).rejects.toMatchObject({ status: 409, code: "HUMAN_REVIEW_REQUIRED" } as ApiError);
    // The engine NEVER mutated the task: title/status/goal/acceptance all byte-identical.
    const after = await db.task.findUniqueOrThrow({ where: { id: task.id } });
    expect(after.status).toBe(before.status);
    expect(after.title).toBe(before.title);
    expect(after.acceptanceCriteria).toBe(before.acceptanceCriteria);
    expect(after.completedAt).toBeNull();
    const project = await db.project.findUniqueOrThrow({ where: { id: task.projectId } });
    expect(project.status).toBe("ACTIVE");
    // The explicit human decision opens the fresh round.
    const decision = await decideReview(A.id, task.id, {
      decision: "CONTINUE_NEW_ROUND",
      reason: "بودجهٔ تازه تأمین شد و می‌خواهم با راهبرد فروش مستقیم ادامه دهم",
    });
    expect(decision.decision).toBe("CONTINUE_NEW_ROUND");
    expect(JSON.parse(decision.snapshot).failedStrategies).toBe(3);
    const restarted = await startAttempt(A.id, task.id, { strategyTitle: "فروش با همکاری شهرداری" });
    expect(restarted.attempt.outcome).toBeNull();
  });

  it("(7) an UNRESOLVED experience never becomes a hard rule — and never counts as failure", async () => {
    const task = await makeTask(A.id, "تست نامشخص‌ها");
    const strategy = "خروجی با فرمت جدید";
    for (let i = 1; i <= 3; i += 1) {
      const started = await startAttempt(A.id, task.id, { strategyTitle: strategy });
      await closeAttempt(A.id, started.attempt.id, {
        outcome: "UNRESOLVED" as const,
        minutesSpent: 10,
        resultNote: `اجرای ${i}: نتیجه‌سنجی ناقص ماند و دادهٔ کافی برای حکم وجود ندارد`,
      });
    }
    // Three UNRESOLVED attempts ≠ three failures: the cap has not moved.
    const guard = await deriveTaskGuard(db, A.id, task.id);
    expect(guard.failedAttemptsSinceDecision).toBe(0);
    expect(guard.escalateReached).toBe(false);
    const again = await startAttempt(A.id, task.id, { strategyTitle: strategy });
    expect(again.attempt.reuseJustification).toBeNull();
    // PARTIAL needs its honest note too.
    await expect(
      closeAttempt(A.id, again.attempt.id, { outcome: "PARTIAL", minutesSpent: 5 })
    ).rejects.toMatchObject({ status: 400, code: "RESULT_NOTE_REQUIRED" } as ApiError);
    await closeAttempt(A.id, again.attempt.id, {
      outcome: "PARTIAL" as const,
      minutesSpent: 25,
      resultNote: "نیمی از مسیر جواب داد؛ نیم دیگر دادهٔ اندازه‌گیری ندارد",
    });
    expect(again.memory.advisory).toBe(true);
  });

  it("(9) an exhausted time budget stops NEW attempts — recording a finished attempt is never blocked", async () => {
    const task = await makeTask(A.id, "بودجهٔ زمان تمام");
    await db.userSettings.upsert({
      where: { userId: A.id },
      create: { userId: A.id, persistenceTimeBudgetMinutes: 40 },
      update: { persistenceTimeBudgetMinutes: 40 },
    });
    const started = await startAttempt(A.id, task.id, { strategyTitle: "روش سنگین زمانی" });
    await closeAttempt(A.id, started.attempt.id, {
      outcome: "UNRESOLVED" as const,
      minutesSpent: 45,
      resultNote: "چهل‌وپنج دقیقه واقعی رفت و نتیجهٔ نهایی هنوز روشن نیست",
    });
    await expect(
      startAttempt(A.id, task.id, { strategyTitle: "روش تازهٔ کم‌زمان" })
    ).rejects.toMatchObject({ status: 409, code: "BUDGET_EXHAUSTED" } as ApiError);
    // Cleanup so the shared user's later tests keep the default caps.
    await db.userSettings.update({
      where: { userId: A.id },
      data: { persistenceTimeBudgetMinutes: 0 },
    });
  });

  it("(10) the user can view ALL records and reasons — and the summary is real arithmetic", async () => {
    const ledger = await listAttempts(A.id, {});
    expect(ledger.records.length).toBeGreaterThan(0);
    const withReason = ledger.records.find((r) => r.failureReason?.includes("نرخ تبدیل"));
    expect(withReason).toBeDefined();
    const summary = await adaptiveSummary(A.id);
    expect(summary.totalAttempts).toBeGreaterThan(0);
    expect(summary.byOutcome.FAILED).toBeGreaterThanOrEqual(6);
    expect(summary.byOutcome.SUCCEEDED).toBeGreaterThanOrEqual(1);
    expect(summary.strategiesTried).toBeGreaterThan(3);
    expect(summary.spentMinutes).toBeGreaterThan(0);
    expect(summary.topFailureCategories.length).toBeGreaterThan(0);
    // Ownership: B sees nothing of A's ledger.
    const bLedger = await listAttempts(B.id, {});
    expect(bLedger.records.length).toBe(0);
    const bSummary = await adaptiveSummary(B.id);
    expect(bSummary.totalAttempts).toBe(0);
    expect(bSummary.byOutcome.FAILED).toBe(0);
    await expect(memoryForTask(B.id, "no-such-task")).rejects.toMatchObject({ status: 404 } as ApiError);
  });

  it("(11) success is recorded ONLY with real evidence — and never completes the task itself", async () => {
    const task = await makeTask(A.id, "موفقیت بی‌شواهد");
    const started = await startAttempt(A.id, task.id, { strategyTitle: "پیش‌فروش با پیام مستقیم" });
    await expect(
      closeAttempt(A.id, started.attempt.id, { outcome: "SUCCEEDED", minutesSpent: 10 })
    ).rejects.toMatchObject({ status: 400, code: "SUCCESS_EVIDENCE_REQUIRED" } as ApiError);
    const closed = await closeAttempt(A.id, started.attempt.id, {
      outcome: "SUCCEEDED" as const,
      minutesSpent: 60,
      costSpent: 250000,
      successEvidence: "دو پیش‌فروش واقعی با رسید پرداخت ثبت شد",
    });
    expect(closed.attempt.successEvidence).toContain("پیش‌فروش");
    // The engine's success is NOT the task's completion — the real flow keeps its own law.
    const taskRow = await db.task.findUniqueOrThrow({ where: { id: task.id } });
    expect(taskRow.status).toBe("TODO");
    expect(taskRow.completedAt).toBeNull();
  });

  it("(12) retries stay consistent: one open attempt, double-close 409, honest auto-close on task completion", async () => {
    const task = await makeTask(A.id, "سازگاری وضعیت‌ها");
    const first = await startAttempt(A.id, task.id, { strategyTitle: "روش اول سازگاری" });
    await expect(
      startAttempt(A.id, task.id, { strategyTitle: "روش دوم سازگاری" })
    ).rejects.toMatchObject({ status: 409, code: "OPEN_ATTEMPT_EXISTS" } as ApiError);
    await closeAttempt(A.id, first.attempt.id, {
      ...FAILED_CLOSE,
      minutesSpent: 20,
      failureCategory: "EXECUTION_ERROR" as const,
      failureReason: "اجرای ناقص و بدون پیگیری باعث از دست رفتن مشتری شد",
    });
    await expect(
      closeAttempt(A.id, first.attempt.id, {
        outcome: "SUCCEEDED" as const,
        minutesSpent: 5,
        successEvidence: "تلاش برای بازنویسی نتیجهٔ بسته‌شده",
      })
    ).rejects.toMatchObject({ status: 409, code: "ALREADY_CLOSED" } as ApiError);
    // The closed row keeps its FIRST honest result — retries never rewrite it.
    const row = await db.strategyAttempt.findUniqueOrThrow({ where: { id: first.attempt.id } });
    expect(row.outcome).toBe("FAILED");
    // Task completion (the real flow) auto-closes an OPEN attempt honestly.
    const second = await startAttempt(A.id, task.id, { strategyTitle: "روش دوم سازگاری" });
    await completeTask(A.id, task.id, { note: "شواهد تکمیل واقعی وظیفه" });
    const closedByCompletion = await db.strategyAttempt.findUniqueOrThrow({ where: { id: second.attempt.id } });
    expect(closedByCompletion.outcome).toBe("UNRESOLVED");
    expect(closedByCompletion.resultNote).toContain("جریان واقعی");
    // A closed task takes no new attempts.
    await expect(
      startAttempt(A.id, task.id, { strategyTitle: "روش سوم سازگاری" })
    ).rejects.toMatchObject({ status: 400, code: "TASK_CLOSED" } as ApiError);
  });

  it("clusterFailedStrategies groups reworded failures and keeps genuine ones apart", () => {
    const now = new Date();
    const mk = (id: string, title: string) => ({
      id,
      strategyTitle: title,
      strategyKey: title,
      endedAt: now,
      failureCategory: "TECHNICAL" as const,
    });
    const clusters = clusterFailedStrategies([
      mk("1", "فروش مستقیم به مشتری"),
      mk("2", "فروش مستقیم مشتری نسخهٔ ۲"),
      mk("3", "فروش با نمایندهٔ مستقل"),
    ]);
    expect(clusters.length).toBe(2);
    expect(clusters[0].attempts.length).toBe(2);
    expect(clusters[1].attempts.length).toBe(1);
  });

  it("clusterFailedStrategies uses MEMBERSHIP matching — a reworded chain cannot escape between members", () => {
    const now = new Date();
    const mk = (id: string, title: string) => ({
      id,
      strategyTitle: title,
      strategyKey: title,
      endedAt: now,
      failureCategory: "TECHNICAL" as const,
    });
    // A~B 0.67, B~C 0.67, A~C 0.33 — under the old representative-only rule C
    // escaped the cluster; membership matching keeps the reworded family in
    // ONE cluster (the conservative anti-retry-loop direction).
    const clusters = clusterFailedStrategies([
      mk("1", "فروش مستقیم"),
      mk("2", "فروش مستقیم سریع"),
      mk("3", "فروش سریع"),
    ]);
    expect(clusters.length).toBe(1);
    expect(clusters[0].attempts.length).toBe(3);
  });

  it("source pins: the attempt engine NEVER mutates tasks, and the real flows close OPEN attempts", () => {
    const moduleSrc = readFileSync(resolve(ROOT, "src/modules/execution/attempts.ts"), "utf8");
    // Zero task mutations inside the engine — the goal is the user's.
    expect(moduleSrc).not.toContain("task.update");
    expect(moduleSrc).not.toContain('tx.task.update');
    expect(moduleSrc).toContain("SUCCESS_EVIDENCE_REQUIRED");
    expect(moduleSrc).toContain("autoCloseForTask");
    const tasksModule = readFileSync(resolve(ROOT, "src/modules/execution/tasks.ts"), "utf8");
    expect(tasksModule).toContain("autoCloseForTask(tx, taskId)");
    const patchRoute = readFileSync(resolve(ROOT, "src/app/api/tasks/[id]/route.ts"), "utf8");
    expect(patchRoute).toContain('autoCloseForTask(tx, id)');
  });
});
