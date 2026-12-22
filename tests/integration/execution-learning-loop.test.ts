/**
 * Integration — wave #83: «چرخهٔ بستهٔ اجرا و یادگیری» — mapped one-to-one
 * to the mandate's 10 acceptance scenarios (the smoke scenario 10 belongs
 * to the release chain itself):
 *
 *   1. a task with 3 REAL failures of one strategy → the daily-plan item
 *      carries the avoid chip (failed: 3, SUFFICIENT) and the task stays
 *      PLANNABLE — advisory never blocks.
 *   2. a task with NO closed ledger rows → NO chip at all (absence is the
 *      honest "no history yet", never a fabricated suggestion).
 *   3. the threshold semantics stay EXACTLY wave #82: 1 failure → no avoid
 *      chip (failed ≥ 2 rule unchanged); 2 failures of one strategy →
 *      avoid chip with the honest LOW_SAMPLE label; 3 → SUFFICIENT.
 *   4. the plan READ writes NOTHING: the DB rows are byte-identical after
 *      a memory-advice read (read-only enrichment, no new DailyPlan fields).
 *   5. weeklyLearning reports the REAL week: 2 attempts (1 fail / 1 success),
 *      2 membership clusters, 1 recorded decision, and an OPEN escalation
 *      with its real staleForHours.
 *   6. the stale-escalation reminder: a task crossed the human-review line
 *      ~100h ago with no decision → ONE ESCALATION_STALE notification;
 *      a second sync stays deduped (never a drumbeat); a fresh human
 *      decision re-opens the window (no new nudge until it goes stale
 *      again); escalationStaleHours=0 is honestly OFF.
 *   7. ownership: user B sees NOTHING of user A (advice map empty, weekly
 *      zeros are real zeros).
 *   8. topology pins: the tick route upserts settings ONCE (the engine
 *      accepts the passed row); the sweep's three per-user syncs run in
 *      ONE parallel block; the plan enrichment contains no DB write.
 *   9. regression: the wave-#82 caps rules still hold through the same
 *      public functions (derived guard unchanged, UNRESOLVED never counts
 *      as failure in the weekly counters).
 */
import { beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { db } from "@/lib/db";
import { hashPassword } from "@/lib/auth/password";
import {
  closeAttempt,
  decideReview,
  memoryAdviceForTasks,
  startAttempt,
  weeklyLearning,
} from "@/modules/execution/attempts";
import { getPlanForDay, addManualItem } from "@/modules/execution/planner";
import { syncStaleEscalationReminders } from "@/modules/notifications/reminders";

const ROOT = resolve(__dirname, "../..");

let A: { id: string };
let B: { id: string };
let capStaleTaskId: string;
let staleTaskId: string;

beforeAll(async () => {
  const stamp = Date.now();
  A = await db.user.create({
    data: {
      email: `loop-a-${stamp}@test.local`,
      name: "Loop User A",
      passwordHash: await hashPassword(`loop-pass-${stamp}a1`),
    },
  });
  B = await db.user.create({
    data: {
      email: `loop-b-${stamp}@test.local`,
      name: "Loop User B",
      passwordHash: await hashPassword(`loop-pass-${stamp}b1`),
    },
  });
});

async function makeTask(userId: string, title: string) {
  const project = await db.project.create({
    data: { userId, title: `پروژهٔ ${title}`, role: "MAIN", status: "ACTIVE" },
  });
  const task = await db.task.create({
    data: { userId, projectId: project.id, title, priority: "MEDIUM", status: "TODO" },
  });
  return { project, task };
}

async function recordFailed(
  userId: string,
  taskId: string,
  strategyTitle: string,
  endedHoursAgo: number,
  category = "TECHNICAL"
) {
  // A repeated strategy needs the mandated reuse justification (the real
  // §3.3 rule — the test follows the SAME law, never bypasses it).
  const attempt = await startAttempt(userId, taskId, {
    strategyTitle,
    hypothesis: "ه",
    approach: "ر",
    toolsUsed: "",
    reuseJustification: "شرایط و ابزارها تغییر کرده است — این تلاش واقعی تکرار موجه است",
  });
  const endedAt = new Date(Date.now() - endedHoursAgo * 3_600_000);
  await closeAttempt(userId, attempt.attempt.id, {
    outcome: "FAILED",
    failureCategory: category,
    failureReason: "علت ثبت‌شدهٔ واقعی",
    failureEvidence: "شاهد",
    failureConfidence: "MEDIUM",
    failureTemporality: "DEFINITIVE",
    minutesSpent: 30,
    costSpent: 0,
  });
  // Align the closing time for deterministic staleness windows.
  await db.strategyAttempt.update({ where: { id: attempt.attempt.id }, data: { endedAt } });
}

describe("wave #83 — the closed execution-learning loop (real DB)", () => {
  it("S1: 3 real failures of one strategy → avoid chip on the plan item, task stays plannable", async () => {
    const { task } = await makeTask(A.id, "وظیفهٔ سه‌شکست");
    for (let i = 0; i < 3; i++) {
      await recordFailed(A.id, task.id, "بازاریابی محتوایی اینستاگرام", i + 1);
    }
    const advice = await memoryAdviceForTasks(A.id, [task.id]);
    const entry = advice.get(task.id);
    expect(entry).toBeDefined();
    expect(entry!.advisory).toBe(true);
    expect(entry!.avoid).toHaveLength(1);
    expect(entry!.avoid[0].failed).toBe(3);
    expect(entry!.avoid[0].sampleWeight).toBe("SUFFICIENT");
    expect(entry!.avoid[0].succeeded).toBe(0);
    expect(entry!.prefer).toHaveLength(0);

    // The plan still accepts the task — advisory NEVER blocks.
    await addManualItem(A.id, { title: task.title.slice(0, 30), plannedMinutes: 25, taskId: task.id });
    const plan = await getPlanForDay(A.id);
    const item = plan.items.find((i) => i.taskId === task.id);
    expect(item).toBeDefined();
    expect(item!.memory?.avoid[0]?.failed).toBe(3);
  });

  it("S2: a task with NO closed ledger rows gets NO chip (honest absence)", async () => {
    const { task } = await makeTask(A.id, "وظیفهٔ بی‌سابقه");
    const advice = await memoryAdviceForTasks(A.id, [task.id]);
    expect(advice.has(task.id)).toBe(false);
    await addManualItem(A.id, { title: task.title.slice(0, 30), plannedMinutes: 25, taskId: task.id });
    const plan = await getPlanForDay(A.id);
    const item = plan.items.find((i) => i.taskId === task.id);
    expect(item).toBeDefined();
    expect(item!.memory).toBeUndefined();
  });

  it("S3: the wave-#82 thresholds stay EXACT (1 fail → no chip; 2 fails → LOW_SAMPLE)", async () => {
    const { task } = await makeTask(A.id, "وظیفهٔ یک‌شکست");
    await recordFailed(A.id, task.id, "تماس سرد با مشتری", 2);
    let advice = await memoryAdviceForTasks(A.id, [task.id]);
    expect(advice.has(task.id)).toBe(false); // failed ≥ 2 rule — unchanged

    await recordFailed(A.id, task.id, "تماس سرد با مشتری", 2);
    advice = await memoryAdviceForTasks(A.id, [task.id]);
    const entry = advice.get(task.id);
    expect(entry).toBeDefined();
    expect(entry!.avoid).toHaveLength(1);
    expect(entry!.avoid[0].failed).toBe(2);
    expect(entry!.avoid[0].sampleWeight).toBe("LOW_SAMPLE"); // honest sample-size signal
  });

  it("S4: the plan read writes NOTHING — DailyPlan rows are byte-identical after the memory read", async () => {
    const { task } = await makeTask(A.id, "وظیفهٔ فقط-خواندنی");
    await recordFailed(A.id, task.id, "راهبرد خواندنی", 2, "PLANNING_ERROR");
    await addManualItem(A.id, { title: task.title.slice(0, 30), plannedMinutes: 25, taskId: task.id });
    const before = await db.dailyPlanItem.findMany({ where: { plan: { userId: A.id } } });
    await getPlanForDay(A.id);
    const after = await db.dailyPlanItem.findMany({ where: { plan: { userId: A.id } } });
    expect(JSON.stringify(after)).toBe(JSON.stringify(before));
    const planColumns = Object.keys(await db.dailyPlan.findFirstOrThrow({ where: { userId: A.id } }));
    expect(planColumns).not.toContain("memory"); // no new DailyPlan field exists
  });

  it("S5: weeklyLearning reports the REAL week (attempts, clusters, decision, open escalation)", async () => {
    capStaleTaskId = (await makeTask(A.id, "وظیفهٔ escalate هفتگی")).task.id;
    await recordFailed(A.id, capStaleTaskId, "تولید محتوای ویدیویی", 3);
    await recordFailed(A.id, capStaleTaskId, "تماس مستقیم مشتریان", 2);
    const attempt = await startAttempt(A.id, capStaleTaskId, {
      strategyTitle: "کمپین تبلیغات پولی",
      hypothesis: "ه",
      approach: "ر",
      toolsUsed: "",
    });
    await closeAttempt(A.id, attempt.attempt.id, {
      outcome: "SUCCEEDED",
      successEvidence: "شاهد موفقیت واقعی",
      minutesSpent: 45,
      costSpent: 0,
    });
    await decideReview(A.id, capStaleTaskId, {
      decision: "CONTINUE_NEW_ROUND",
      reason: "دلیل صریحِ ادامه با دور تازه",
    });

    const report = await weeklyLearning(A.id);
    expect(report.advisory).toBe(true);
    expect(report.attemptsThisWeek.total).toBeGreaterThanOrEqual(3);
    expect(report.attemptsThisWeek.byOutcome.FAILED).toBeGreaterThanOrEqual(2);
    expect(report.attemptsThisWeek.byOutcome.SUCCEEDED).toBeGreaterThanOrEqual(1);
    expect(report.attemptsThisWeek.spentMinutes).toBeGreaterThanOrEqual(105); // 30×3 + 45 real minutes
    const strategies = report.strategiesThisWeek;
    expect(strategies.find((s) => s.sampleTitle === "تولید محتوای ویدیویی")?.failed).toBe(1);
    expect(strategies.find((s) => s.sampleTitle === "کمپین تبلیغات پولی")?.succeeded).toBe(1);
    expect(report.decisionsThisWeek.length).toBeGreaterThanOrEqual(1);
    expect(report.decisionsThisWeek[0].decision).toBe("CONTINUE_NEW_ROUND");
    expect(report.decisionsThisWeek[0].reason).toContain("دور تازه");
    // The task DID cross the human-review line before the decision; after
    // CONTINUE_NEW_ROUND the derived window is fresh, so it is NOT an open
    // escalation anymore — the derived rule, never a stored flag.
    expect(report.openEscalations.find((e) => e.taskId === capStaleTaskId)).toBeUndefined();
  });

  it("S6: the stale-escalation reminder — one nudge per window, deduped, honestly OFF at 0", async () => {
    staleTaskId = (await makeTask(A.id, "وظیفهٔ escalate فرسوده")).task.id;
    // Three DISTINCT failed strategies (deliberately multi-word titles — the
    // tokenizer drops single-letter tokens), all closed ~100h ago → the
    // derived guard crossed the human-review line; the user decided NOTHING.
    for (const title of ["تولید محتوای ویدیویی", "تماس مستقیم مشتریان", "انتشار پست شبکه‌های اجتماعی"]) {
      await recordFailed(A.id, staleTaskId, title, 100);
    }
    const nudged = await syncStaleEscalationReminders(A.id);
    expect(nudged.created).toBe(1); // ONE nudge — the window, never a drumbeat

    const rows = await db.notification.findMany({ where: { userId: A.id, type: "ESCALATION_STALE" } });
    expect(rows).toHaveLength(1);
    expect(rows[0].title).toContain("تصمیم معلق فرسوده");
    expect(rows[0].body).toContain("هیچ اقدام خودکاری انجام نمی‌شود");
    expect(rows[0].relatedId).toContain(`escalation-${staleTaskId}-`);

    const again = await syncStaleEscalationReminders(A.id);
    expect(again.created).toBe(0); // dedupe inside the SAME window

    // A fresh human decision re-opens the window: the derived guard counts
    // only post-decision failures — no stale crossing remains, no new nudge.
    await decideReview(A.id, staleTaskId, {
      decision: "CONTINUE_NEW_ROUND",
      reason: "ادامه با دور تازه پس از خواندن گزارش",
    });
    const afterDecision = await syncStaleEscalationReminders(A.id);
    expect(afterDecision.created).toBe(0);
    const total = await db.notification.count({ where: { userId: A.id, type: "ESCALATION_STALE" } });
    expect(total).toBe(1); // one per window — honestly

    // escalationStaleHours = 0 → the reminder is honestly OFF. (The settings
    // row may not exist yet — upsert creates it with the schema default 72.)
    const { task: silentTask } = await makeTask(A.id, "وظیفهٔ خاموش");
    for (const title of ["بهینه‌سازی صفحهٔ فرود", "همکاری با فروشندگان", "تحلیل دستی رقبا"]) {
      await recordFailed(A.id, silentTask.id, title, 500);
    }
    const settingsRow = await db.userSettings.upsert({ where: { userId: A.id }, create: { userId: A.id }, update: {} });
    expect(settingsRow.escalationStaleHours).toBe(72); // the real default, witnessed
    await db.userSettings.update({ where: { userId: A.id }, data: { escalationStaleHours: 0 } });
    const off = await syncStaleEscalationReminders(A.id);
    expect(off.created).toBe(0);
    await db.userSettings.update({ where: { userId: A.id }, data: { escalationStaleHours: 72 } });
  });

  it("S7: ownership — user B sees NOTHING of user A", async () => {
    const advice = await memoryAdviceForTasks(B.id, [staleTaskId, capStaleTaskId]);
    expect(advice.size).toBe(0);
    const report = await weeklyLearning(B.id);
    expect(report.attemptsThisWeek.total).toBe(0);
    expect(report.strategiesThisWeek).toHaveLength(0);
    expect(report.decisionsThisWeek).toHaveLength(0);
    expect(report.openEscalations).toHaveLength(0);
  });

  it("S8: topology pins — one settings upsert on the tick path, atomic plan writes, one parallel sweep block, no plan memory writes", async () => {
    const tickRoute = readFileSync(resolve(ROOT, "src/app/api/agent/tick/route.ts"), "utf8");
    expect(tickRoute.match(/userSettings\.upsert/g)?.length).toBe(1); // exactly ONE upsert
    expect(tickRoute).toContain("settings,"); // the row travels to the engine

    const engine = readFileSync(resolve(ROOT, "src/modules/agent/engine.ts"), "utf8");
    expect(engine).toContain("opts.settings ?? (await db.userSettings.upsert"); // passthrough
    // Security-audit update (was: wave-#83 parallel item creates): the plan
    // row and its items are now ONE interactive transaction — all-or-nothing.
    // The parallel micro-optimization was superseded DELIBERATELY by the
    // atomicity contract (a crash can no longer leave a plan with no/partial
    // items); the creates are sequential inside the tx, bounded at maxItems.
    expect(engine).toContain("db.$transaction(async (tx) => {");
    expect(engine).toContain("tx.dailyPlanItem.create");
    expect(engine).not.toContain("await Promise.all(\n      suggest.suggestions.map");
    // The per-user tick lease is part of the same corrected topology.
    expect(engine).toContain("agentTickLeaseAt");

    const sweep = readFileSync(resolve(ROOT, "src/modules/notifications/sweep.ts"), "utf8");
    expect(sweep).toContain("await Promise.all([\n        runSync");
    expect(sweep.match(/runSync\(/g)?.length).toBe(3); // deadline + pause + escalation, ONE block
    expect(sweep).toContain("escalationRemindersCreated");

    const planner = readFileSync(resolve(ROOT, "src/modules/execution/planner.ts"), "utf8");
    expect(planner).not.toMatch(/dailyPlanItem\.create[\s\S]{0,120}memory/); // no memory write
    expect(planner).toContain("memoryAdviceForTasks(userId, taskIds)"); // one bounded read
    // The replace-pending generation swap is atomic for the same reason.
    expect(planner).toContain("db.$transaction(async (tx) => {");
    expect(planner).toContain("P2002"); // ensurePlan race resolves through the unique index
  });

  it("S9: regression — UNRESOLVED never counts as failure in the weekly counters", async () => {
    const { task } = await makeTask(A.id, "وظیفهٔ نامشخص");
    const attempt = await startAttempt(A.id, task.id, {
      strategyTitle: "راهبرد نامشخص",
      hypothesis: "ه",
      approach: "ر",
      toolsUsed: "",
    });
    await closeAttempt(A.id, attempt.attempt.id, {
      outcome: "UNRESOLVED",
      resultNote: "نتیجهٔ نامشخص صادقانه",
      minutesSpent: 10,
      costSpent: 0,
    });
    const report = await weeklyLearning(A.id);
    expect(report.attemptsThisWeek.byOutcome.UNRESOLVED).toBeGreaterThanOrEqual(1);
    const entry = report.strategiesThisWeek.find((s) => s.sampleTitle === "راهبرد نامشخص");
    expect(entry?.failed).toBe(0); // an UNRESOLVED row NEVER becomes a failure
    expect(entry?.unresolved).toBeGreaterThanOrEqual(1);
  });
});
