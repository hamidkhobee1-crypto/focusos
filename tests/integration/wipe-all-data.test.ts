/**
 * Integration — wave #90: «کلیک قابلیت پاک کردن تمام موارد ایجاد شده را هم
 * اضافه کن به طوری که تمام برنامه‌های ایجاد شده پاک گردند». The REAL
 * POST /api/settings/wipe-all-data route against the real test database.
 *
 * The contract under test:
 *  1. ONE click wipes EVERY business family the user created — ideas (with
 *     scores), projects (with goals/milestones/phases/deliverables/launch
 *     items/research runs), tasks (with checklists, dependencies, time
 *     entries, attempts, reviews, pauses, focus sessions), daily plans,
 *     experiments, evidence, risks, decisions, financial transactions,
 *     opportunities (with radar analyses), weekly reviews, notifications —
 *     and the answer reports the REAL per-model counts (never invented);
 *  2. what SURVIVES by design: the account (email/password hash untouched),
 *     the UserSettings row, backups and the audit trail — the wipe itself
 *     is audited (data.wipe_all) with the counts as metadata;
 *  3. another user's data is strictly untouched (absolute ownership);
 *  4. a second wipe on an EMPTY workspace is the honest zero — no invented
 *     "deleted" numbers;
 *  5. the destructive ceiling is tight AND per-user: 2 wipes / hour derived
 *     from the audit trail itself — a fresh IP never bypasses it, and a
 *     NAT-shared office never locks out its other users (429 beyond);
 *  6. an invalid session is refused (401).
 */
import { beforeAll, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { hashPassword } from "@/lib/auth/password";
import { signSession } from "@/lib/auth/session";

const state = vi.hoisted(() => ({ token: "" }));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (name === "fos_session" ? { value: state.token } : undefined),
  }),
}));

import { POST as wipePOST } from "@/app/api/settings/wipe-all-data/route";

let A: { id: string; email: string; passwordHash: string };
let B: { id: string };
let bIdeaId: string;

/** Each call uses a DISTINCT x-forwarded-for → its own honest rate bucket. */
function postReq(ip: string) {
  return new NextRequest("http://localhost/api/settings/wipe-all-data", {
    method: "POST",
    headers: { "content-type": "application/json", "x-forwarded-for": ip },
  });
}

type WipeBody = { ok: boolean; data: { message: string; counts: Record<string, number> } };

beforeAll(async () => {
  const stamp = Date.now();
  const passwordHash = await hashPassword(`wipe-pass-${stamp}a1`);
  A = await db.user.create({
    data: {
      email: `wipe-a-${stamp}@test.local`,
      name: "Wipe User A",
      passwordHash,
      settings: { create: {} },
    },
  });
  B = await db.user.create({
    data: {
      email: `wipe-b-${stamp}@test.local`,
      name: "Wipe User B",
      passwordHash: await hashPassword(`wipe-pass-${stamp}b1`),
      settings: { create: { theme: "MIDNIGHT" } },
    },
  });

  // ── User A: one row in EVERY wiped family ──
  const idea = await db.idea.create({
    data: { userId: A.id, title: "ایدهٔ مارکر پاک‌سازی", description: "بدنهٔ ایده" },
  });
  await db.ideaScore.create({
    data: {
      ideaId: idea.id,
      userId: A.id,
      revenue: 80,
      problemIntensity: 70,
      technicalFeasibility: 60,
      lowCapital: 75,
      automation: 65,
      customerReach: 55,
      testSpeed: 85,
      competitiveEdge: 50,
      finalScore: 68.5,
    },
  });
  const project = await db.project.create({
    data: { userId: A.id, title: "پروژهٔ مارکر پاک‌سازی" },
  });
  const goal = await db.projectGoal.create({
    data: { projectId: project.id, userId: A.id, title: "هدف پروژه" },
  });
  const milestone = await db.projectMilestone.create({
    data: { projectId: project.id, userId: A.id, title: "نقطهٔ عطف" },
  });
  const phase = await db.projectPhase.create({
    data: { projectId: project.id, userId: A.id, title: "فاز اول" },
  });
  await db.deliverable.create({
    data: { projectId: project.id, userId: A.id, title: "تحویل‌دادنی" },
  });
  await db.launchItem.create({
    data: { projectId: project.id, userId: A.id, title: "قلم اجرا" },
  });
  await db.researchRun.create({
    data: {
      userId: A.id,
      ideaTitle: "پژوهش رادار",
      queries: "[]",
      stats: "{}",
      hits: "[]",
    },
  });
  const task1 = await db.task.create({
    data: { userId: A.id, projectId: project.id, title: "وظیفهٔ اول" },
  });
  const task2 = await db.task.create({
    data: { userId: A.id, projectId: project.id, title: "وظیفهٔ دوم" },
  });
  await db.taskChecklist.create({
    data: { taskId: task1.id, userId: A.id, text: "بند چک‌لیست" },
  });
  await db.taskDependency.create({
    data: { taskId: task2.id, dependsOnTaskId: task1.id },
  });
  await db.timeEntry.create({
    data: { userId: A.id, taskId: task1.id, projectId: project.id, minutes: 25, startedAt: new Date() },
  });
  await db.focusSession.create({
    data: { userId: A.id, taskId: task1.id, plannedMinutes: 25 },
  });
  await db.strategyAttempt.create({
    data: {
      userId: A.id,
      taskId: task1.id,
      projectId: project.id,
      strategyTitle: "راهبرد اول",
      strategyKey: "outreach-warm",
    },
  });
  await db.adaptiveReviewDecision.create({
    data: {
      userId: A.id,
      taskId: task1.id,
      projectId: project.id,
      decision: "CONTINUE",
      reason: "ادامه با اصلاح",
    },
  });
  await db.pauseRecord.create({
    data: {
      userId: A.id,
      taskId: task1.id,
      projectId: project.id,
      kind: "TASK",
      category: "MOTIVATION",
      reason: "انگیزه کم شد",
      nextAction: "شروع ۱۵ دقیقه‌ای",
    },
  });
  const plan = await db.dailyPlan.create({
    data: { userId: A.id, date: "2026-12-19" },
  });
  await db.dailyPlanItem.create({
    data: { planId: plan.id, title: "قلم برنامهٔ امروز" },
  });
  await db.experiment.create({ data: { userId: A.id, title: "آزمایش مارکر" } });
  await db.evidence.create({ data: { userId: A.id, title: "سند مارکر" } });
  await db.risk.create({ data: { userId: A.id, title: "ریسک مارکر" } });
  await db.decision.create({ data: { userId: A.id, title: "تصمیم مارکر" } });
  await db.financialTransaction.create({
    data: { userId: A.id, type: "INCOME", amount: 1_500_000, occurredAt: new Date() },
  });
  const opportunity = await db.opportunity.create({
    data: { userId: A.id, title: "فرصت مارکر" },
  });
  await db.radarAnalysis.create({
    data: {
      userId: A.id,
      ideaTitle: "رادار فرصت",
      summary: "خلاصهٔ واقعی",
      proposals: "[]",
    },
  });
  await db.weeklyReview.create({
    data: { userId: A.id, weekStart: "2026-12-15", builtWhat: "یک نمونه" },
  });
  await db.notification.create({
    data: { userId: A.id, type: "SYSTEM", title: "خوش آمدید", body: "نوتیفیکیشن مارکر" },
  });

  // ── User B: data that MUST survive ──
  const bIdea = await db.idea.create({
    data: { userId: B.id, title: "ایدهٔ کاربر B" },
  });
  bIdeaId = bIdea.id;
  const bProject = await db.project.create({
    data: { userId: B.id, title: "پروژهٔ کاربر B" },
  });
  await db.task.create({
    data: { userId: B.id, projectId: bProject.id, title: "وظیفهٔ کاربر B" },
  });

  state.token = await signSession(A.id, 0);
});

describe("wave #90 — wipe ALL created data through the REAL route", () => {
  it("an invalid session is refused (401)", async () => {
    const saved = state.token;
    state.token = "not-a-valid-session";
    try {
      const res = await wipePOST(postReq("10.90.0.1"));
      expect(res.status).toBe(401);
    } finally {
      state.token = saved;
    }
  });

  it("wipes EVERY business family and reports the real per-model counts", async () => {
    const res = await wipePOST(postReq("10.90.0.2"));
    expect(res.status).toBe(200);
    const body = (await res.json()) as WipeBody;
    expect(body.ok).toBe(true);
    const { counts, message } = body.data;
    // The counts are the REAL seeded rows — nothing invented, nothing hidden.
    expect(counts.ideas).toBe(1);
    expect(counts.ideaScores).toBeUndefined(); // cascaded with the idea, never double-counted
    expect(counts.tasks).toBe(2);
    expect(counts.projects).toBe(1);
    expect(counts.projectGoals).toBe(1);
    expect(counts.projectMilestones).toBe(1);
    expect(counts.projectPhases).toBe(1);
    expect(counts.deliverables).toBe(1);
    expect(counts.launchItems).toBe(1);
    expect(counts.researchRuns).toBe(1);
    expect(counts.taskChecklistItems).toBe(1);
    expect(counts.taskDependencies).toBe(1);
    expect(counts.timeEntries).toBe(1);
    expect(counts.focusSessions).toBe(1);
    expect(counts.strategyAttempts).toBe(1);
    expect(counts.adaptiveReviewDecisions).toBe(1);
    expect(counts.pauseRecords).toBe(1);
    expect(counts.dailyPlans).toBe(1);
    expect(counts.dailyPlanItems).toBe(1);
    expect(counts.experiments).toBe(1);
    expect(counts.evidence).toBe(1);
    expect(counts.risks).toBe(1);
    expect(counts.decisions).toBe(1);
    expect(counts.financialTransactions).toBe(1);
    expect(counts.opportunities).toBe(1);
    expect(counts.radarAnalyses).toBe(1);
    expect(counts.weeklyReviews).toBe(1);
    expect(counts.notifications).toBe(1);
    expect(message).toContain("پاک‌سازی کامل شد");

    // ── the database is REALLY empty for A — table by table ──
    expect(await db.idea.count({ where: { userId: A.id } })).toBe(0);
    expect(await db.ideaScore.count({ where: { userId: A.id } })).toBe(0);
    expect(await db.project.count({ where: { userId: A.id } })).toBe(0);
    expect(await db.projectGoal.count({ where: { userId: A.id } })).toBe(0);
    expect(await db.projectMilestone.count({ where: { userId: A.id } })).toBe(0);
    expect(await db.projectPhase.count({ where: { userId: A.id } })).toBe(0);
    expect(await db.deliverable.count({ where: { userId: A.id } })).toBe(0);
    expect(await db.launchItem.count({ where: { userId: A.id } })).toBe(0);
    expect(await db.researchRun.count({ where: { userId: A.id } })).toBe(0);
    expect(await db.task.count({ where: { userId: A.id } })).toBe(0);
    expect(await db.taskChecklist.count({ where: { userId: A.id } })).toBe(0);
    expect(await db.timeEntry.count({ where: { userId: A.id } })).toBe(0);
    expect(await db.focusSession.count({ where: { userId: A.id } })).toBe(0);
    expect(await db.strategyAttempt.count({ where: { userId: A.id } })).toBe(0);
    expect(await db.adaptiveReviewDecision.count({ where: { userId: A.id } })).toBe(0);
    expect(await db.pauseRecord.count({ where: { userId: A.id } })).toBe(0);
    expect(await db.dailyPlan.count({ where: { userId: A.id } })).toBe(0);
    expect(await db.dailyPlanItem.count({ where: { plan: { userId: A.id } } })).toBe(0);
    expect(await db.experiment.count({ where: { userId: A.id } })).toBe(0);
    expect(await db.evidence.count({ where: { userId: A.id } })).toBe(0);
    expect(await db.risk.count({ where: { userId: A.id } })).toBe(0);
    expect(await db.decision.count({ where: { userId: A.id } })).toBe(0);
    expect(await db.financialTransaction.count({ where: { userId: A.id } })).toBe(0);
    expect(await db.opportunity.count({ where: { userId: A.id } })).toBe(0);
    expect(await db.radarAnalysis.count({ where: { userId: A.id } })).toBe(0);
    expect(await db.weeklyReview.count({ where: { userId: A.id } })).toBe(0);
    expect(await db.notification.count({ where: { userId: A.id } })).toBe(0);
    // The userless join table: both sides of the pair belonged to A.
    expect(await db.taskDependency.count({ where: { task: { userId: A.id } } })).toBe(0);
  });

  it("identity, settings and backups survive; the wipe is audited with its counts", async () => {
    const user = await db.user.findUniqueOrThrow({ where: { id: A.id } });
    expect(user.email).toBe(A.email);
    expect(user.passwordHash).toBe(A.passwordHash);
    const settings = await db.userSettings.findUniqueOrThrow({ where: { userId: A.id } });
    expect(settings.dailyCapacityMinutes).toBe(180); // factory default — preferences untouched

    const audit = await db.auditLog.findFirst({
      where: { userId: A.id, action: "data.wipe_all" },
      orderBy: { createdAt: "desc" },
    });
    expect(audit).not.toBeNull();
    const meta = JSON.parse(audit?.meta ?? "{}") as Record<string, number>;
    expect(meta.ideas).toBe(1);
    expect(meta.tasks).toBe(2);
  });

  it("another user's data is strictly untouched (absolute ownership)", async () => {
    const bIdea = await db.idea.findUniqueOrThrow({ where: { id: bIdeaId } });
    expect(bIdea.title).toBe("ایدهٔ کاربر B");
    expect(await db.task.count({ where: { userId: B.id } })).toBe(1);
    const bSettings = await db.userSettings.findUniqueOrThrow({ where: { userId: B.id } });
    expect(bSettings.theme).toBe("MIDNIGHT");
  });

  it("a second wipe on the EMPTY workspace is the honest zero (no invented numbers)", async () => {
    const res = await wipePOST(postReq("10.90.0.3"));
    expect(res.status).toBe(200);
    const body = (await res.json()) as WipeBody;
    expect(body.data.message).toContain("هیچ داده‌ای برای پاک‌سازی وجود نداشت");
    for (const count of Object.values(body.data.counts)) {
      expect(count).toBe(0);
    }
  });

  it("the destructive ceiling is per-USER: two wipes used, a fresh IP cannot bypass it", async () => {
    // User A already wiped twice (the real wipe + the honest zero above).
    const blocked = await wipePOST(postReq("10.90.0.4"));
    expect(blocked.status).toBe(429);
    const body = (await blocked.json()) as { error?: { message?: string } };
    expect(body.error?.message).toContain("سقف این عملیات ۲ بار در ساعت");
    // A brand-new IP — the old per-IP bypass does not exist for this ceiling.
    const stillBlocked = await wipePOST(postReq("10.90.9.9"));
    expect(stillBlocked.status).toBe(429);
  });

  it("the route keeps its documented shape (source pins)", async () => {
    const { readFileSync } = await import("node:fs");
    const route = readFileSync("src/app/api/settings/wipe-all-data/route.ts", "utf8");
    // OUTER coarse per-IP gate stays declared (the mutation pin requires it).
    expect(route).toContain('key: "settings:wipe-all", max: 20');
    // INNER: the real ceiling is the audit trail itself — per-user, durable.
    expect(route).toContain("WIPES_PER_HOUR = 2");
    expect(route).toContain('action: "data.wipe_all"');
    expect(route).toContain("recentWipes");
    expect(route).toContain("wipeAllUserData");
    const service = readFileSync("src/modules/wipe/service.ts", "utf8");
    // ONE atomic transaction — a half-wiped workspace is never possible.
    expect(service).toContain("db.$transaction");
    // The audit row is written INSIDE the transaction with the real counts.
    expect(service).toContain('action: "data.wipe_all"');
    expect(service).toContain("meta: counts");
    // Usage telemetry and device registrations are deliberately NOT wiped.
    expect(service).not.toContain("aiRequest.deleteMany");
    expect(service).not.toContain("pushSubscription.deleteMany");
  });

  it("the heavy transaction carries an explicit remote-honest budget (wave-#91 source pin)", async () => {
    // Production RCA (Workers Observability, verbatim): prisma:error —
    // "Transaction API error: Transaction not found. Transaction ID is
    // invalid, refers to an old closed transaction". Prisma's SILENT 5s
    // default expired the 27+-statement wipe on the remote engine while the
    // same code passed all local real-DB scenarios. The budget is now
    // explicit, exported, and generous-but-bounded — a source pin, because
    // no local database is slow enough to exercise this regression again.
    const { readFileSync } = await import("node:fs");
    const service = readFileSync("src/modules/wipe/service.ts", "utf8");
    expect(service).toContain("WIPE_TRANSACTION_TIMEOUT_MS = 120_000");
    expect(service).toContain("WIPE_TRANSACTION_MAX_WAIT_MS = 10_000");
    expect(service).toContain("timeout: WIPE_TRANSACTION_TIMEOUT_MS");
    expect(service).toContain("maxWait: WIPE_TRANSACTION_MAX_WAIT_MS");
  });
});
