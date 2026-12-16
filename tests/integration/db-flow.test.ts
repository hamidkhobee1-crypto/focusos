/**
 * Integration tests — real DB (LibSQL file), real services, real gatekeeper.
 * Covers: auth data creation, gatekeeper invariants, task completion rule,
 * focus session lifecycle, ownership isolation, planner, backup/restore.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { hashPassword } from "@/lib/auth/password";
import {
  activateProject,
  evaluateGatekeeperState,
  startResearch,
} from "@/modules/projects/gatekeeper";
import { completeTask } from "@/modules/execution/tasks";
import { startFocus, stopFocus } from "@/modules/execution/focus";
import { interruptFocus } from "@/modules/execution/pauses";
import { generatePlan, moveItemToTomorrow } from "@/modules/execution/planner";
import { exportBackup, restoreBackup } from "@/modules/backups/service";
import { buildReport } from "@/modules/reports/summary";
import { deleteIdea } from "@/modules/ideas/service";
import { ApiError } from "@/lib/api/api-error";
import { computeFinalScore } from "@/modules/scoring/engine";

let userA: { id: string; email: string };
let userB: { id: string; email: string };
let emailCounter = 0;

async function makeUser(name: string) {
  const email = `test-${Date.now()}-${emailCounter++}-${name}@focusos.local`;
  const user = await db.user.create({
    data: {
      email,
      name: `User ${name}`,
      passwordHash: await hashPassword("Password123"),
      settings: { create: { timezone: "Asia/Tehran", dailyCapacityMinutes: 180 } },
    },
    include: { settings: true },
  });
  return user;
}

beforeAll(async () => {
  userA = await makeUser("A");
  userB = await makeUser("B");
});

describe("auth data", () => {
  it("creates user with default settings", async () => {
    const u = await db.user.findUnique({ where: { id: userA.id }, include: { settings: true } });
    expect(u?.settings?.timezone).toBe("Asia/Tehran");
    expect(u?.settings?.dailyCapacityMinutes).toBe(180);
  });
});

describe("project gatekeeper", () => {
  it("enforces exactly one active primary + explicit switch", async () => {
    const projA = await db.project.create({
      data: { userId: userA.id, title: "پروژه A", role: "MAIN", status: "PLANNED" },
    });
    const res = await activateProject(userA.id, projA.id, false);
    expect(res.pausedProject).toBeNull();
    const projB = await db.project.create({
      data: { userId: userA.id, title: "پروژه B", role: "MAIN", status: "PLANNED" },
    });
    await expect(activateProject(userA.id, projB.id, false)).rejects.toMatchObject({
      status: 409,
      code: "PRIMARY_ACTIVE_EXISTS",
    } as ApiError);
    const switched = await activateProject(userA.id, projB.id, true);
    expect(switched.pausedProject?.id).toBe(projA.id);
    const a = await db.project.findUniqueOrThrow({ where: { id: projA.id } });
    const b = await db.project.findUniqueOrThrow({ where: { id: projB.id } });
    expect(a.status).toBe("PAUSED");
    expect(a.pauseReason).toBeTruthy();
    expect(b.status).toBe("ACTIVE");
    const decision = await db.decision.findFirst({ where: { userId: userA.id, kind: "PROJECT_SWITCH" } });
    expect(decision).not.toBeNull();
  });

  it("allows max one research project", async () => {
    const r1 = await db.project.create({ data: { userId: userA.id, title: "تحقیق ۱", role: "RESEARCH", status: "RESEARCH" } });
    await startResearch(userA.id, r1.id);
    const r2 = await db.project.create({ data: { userId: userA.id, title: "تحقیق ۲", role: "MAIN", status: "PLANNED" } });
    await expect(startResearch(userA.id, r2.id)).rejects.toMatchObject({ status: 409, code: "RESEARCH_EXISTS" } as ApiError);
  });

  it("pure rule evaluation flags violations", () => {
    const state = evaluateGatekeeperState([
      { id: "1", title: "a", status: "ACTIVE", role: "MAIN" },
      { id: "2", title: "b", status: "ACTIVE", role: "MAIN" },
      { id: "3", title: "r1", status: "RESEARCH", role: "RESEARCH" },
      { id: "4", title: "r2", status: "RESEARCH", role: "RESEARCH" },
    ]);
    expect(state.violations).toHaveLength(2);
  });
});

describe("task completion rule", () => {
  it("requires acceptance criteria and a fully ticked checklist", async () => {
    const proj = await db.project.create({
      data: { userId: userA.id, title: "پروژه وظیفه", role: "MAIN", status: "ACTIVE" },
    });
    const noCriteria = await db.task.create({
      data: { userId: userA.id, projectId: proj.id, title: "بدون معیار", estimatedMinutes: 30 },
    });
    await expect(completeTask(userA.id, noCriteria.id)).rejects.toMatchObject({
      status: 400,
      code: "ACCEPTANCE_MISSING",
    } as ApiError);

    const withCriteria = await db.task.create({
      data: {
        userId: userA.id, projectId: proj.id, title: "با معیار", estimatedMinutes: 45,
        acceptanceCriteria: "کد تست‌شده و مستند باشد",
      },
    });
    await db.taskChecklist.create({ data: { userId: userA.id, taskId: withCriteria.id, text: "گام ۱", done: false, order: 1 } });
    await expect(completeTask(userA.id, withCriteria.id)).rejects.toMatchObject({
      status: 400,
      code: "CHECKLIST_INCOMPLETE",
    } as ApiError);

    await db.taskChecklist.updateMany({ where: { taskId: withCriteria.id }, data: { done: true } });
    const res = await completeTask(userA.id, withCriteria.id, { note: "پیاده‌سازی کامل شد", url: "https://example.com/pr/1" });
    expect(res.task.status).toBe("DONE");
    expect(res.task.completedAt).not.toBeNull();
    expect(res.evidenceCreated).toBe(true);
    const again = await completeTask(userA.id, withCriteria.id);
    expect(again.alreadyDone).toBe(true);
  });
});

describe("focus sessions", () => {
  it("start sets IN_PROGRESS, stop writes TimeEntry and updates actualMinutes", async () => {
    const proj = await db.project.create({
      data: { userId: userA.id, title: "پروژه تمرکز", role: "MAIN", status: "ACTIVE" },
    });
    const task = await db.task.create({
      data: { userId: userA.id, projectId: proj.id, title: "کار تمرکز", estimatedMinutes: 25 },
    });
    const started = await startFocus(userA.id, task.id, 25);
    expect(started.resumed).toBe(false);
    const resumed = await startFocus(userA.id, task.id, 25);
    expect(resumed.resumed).toBe(true);
    expect(resumed.session.id).toBe(started.session.id);
    const t = await db.task.findUniqueOrThrow({ where: { id: task.id } });
    expect(t.status).toBe("IN_PROGRESS");
    const stopped = await stopFocus(userA.id, { result: "نتیجه ثبت شد", notes: "" });
    expect(stopped.minutes).toBeGreaterThanOrEqual(1);
    const entry = await db.timeEntry.findFirst({ where: { taskId: task.id, source: "FOCUS" } });
    expect(entry).not.toBeNull();
    const t2 = await db.task.findUniqueOrThrow({ where: { id: task.id } });
    expect(t2.actualMinutes).toBe(entry!.minutes);
    await expect(stopFocus(userA.id, { result: "", notes: "" })).rejects.toMatchObject({
      status: 409,
      code: "NO_ACTIVE_SESSION",
    } as ApiError);
  });

  it("abandon creates no time entry", async () => {
    const proj = await db.project.create({
      data: { userId: userA.id, title: "پروژه تمرکز۲", role: "MAIN", status: "ACTIVE" },
    });
    const task = await db.task.create({
      data: { userId: userA.id, projectId: proj.id, title: "کار رهاشده", estimatedMinutes: 20 },
    });
    await startFocus(userA.id, task.id, 20);
    // Wave #80 — abandonment now carries the MANDATORY structured reason.
    await interruptFocus(userA.id, {
      category: "ENERGY",
      reason: "تمرکز قطع شد — دلیل ثبت‌شده در دفتر توقف‌ها",
      nextAction: "بعد از استراحت، با همان وظیفه ادامه بده",
    });
    const entries = await db.timeEntry.count({ where: { taskId: task.id } });
    expect(entries).toBe(0);
    const session = await db.focusSession.findFirstOrThrow({ where: { taskId: task.id } });
    expect(session.status).toBe("ABANDONED");
  });
});

describe("ownership isolation (IDOR guard at service layer)", () => {
  it("user B cannot touch user A's records", async () => {
    const idea = await db.idea.create({ data: { userId: userA.id, title: "ایده اختصاصی A" } });
    await expect(deleteIdea(userB.id, idea.id)).rejects.toMatchObject({ status: 404 } as ApiError);
    await deleteIdea(userA.id, idea.id);
    expect(await db.idea.count({ where: { id: idea.id } })).toBe(0);
  });

  it("restore rejects rows owned by another user", async () => {
    const foreign = await db.idea.create({ data: { userId: userA.id, title: "ایده A در پشتیبان B" } });
    const res = await restoreBackup(userB.id, {
      focusos: true,
      version: 1,
      ideas: [{ id: foreign.id, userId: userA.id, title: "hijack", createdAt: new Date().toISOString() }],
    });
    expect(res.restored.ideas ?? 0).toBe(0);
  });
});

describe("planner", () => {
  it("generates at most 3 items from real open tasks and requires a reason to move", async () => {
    const proj = await db.project.create({
      data: { userId: userA.id, title: "پروژه برنامه", role: "MAIN", status: "ACTIVE" },
    });
    for (let i = 0; i < 5; i++) {
      await db.task.create({
        data: {
          userId: userA.id, projectId: proj.id, title: `وظیفه ${i + 1}`,
          estimatedMinutes: 30, priority: i === 0 ? "CRITICAL" : "MEDIUM",
        },
      });
    }
    const { plan } = await generatePlan(userA.id, { replacePending: true });
    expect(plan.isRestDay).toBe(false);
    const items = await db.dailyPlanItem.count({ where: { planId: plan.id, source: "SYSTEM" } });
    expect(items).toBeLessThanOrEqual(3);
    expect(items).toBeGreaterThanOrEqual(1);
    // Decision #64 — the engine's reasons are persisted and every serialized
    // item carries the honest «چرا» + approach + possible-resource links.
    // Reasons may be honestly empty for an unremarkable task, but the TOP
    // suggestion (CRITICAL priority here) always has at least one reason.
    const systemItems = plan.items.filter((it) => it.source === "SYSTEM");
    expect(systemItems.length).toBeGreaterThan(0);
    expect(systemItems[0]!.reasons!.length).toBeGreaterThan(0);
    for (const it of systemItems) {
      expect(Array.isArray(it.reasons)).toBe(true);
      expect(it.approach!.length).toBeGreaterThanOrEqual(2);
      expect(it.resources!.length).toBeGreaterThanOrEqual(3);
      expect(it.resources!.every((r) => r.url.startsWith("https://"))).toBe(true);
    }
    const firstItem = (await db.dailyPlanItem.findFirst({ where: { planId: plan.id, source: "SYSTEM" } }))!;
    await expect(moveItemToTomorrow(userA.id, firstItem.id, "")).rejects.toMatchObject({
      status: 400,
      code: "REASON_REQUIRED",
    } as ApiError);
    const moved = await moveItemToTomorrow(userA.id, firstItem.id, "وقت کافی نبود");
    expect(moved.movedReason).toBe("وقت کافی نبود");
    // The moved item keeps the enrichment contract too.
    expect(Array.isArray(moved.approach)).toBe(true);
    expect(moved.resources!.every((r) => r.url.startsWith("https://"))).toBe(true);
  });

  it("rest day wipes pending items", async () => {
    const { setRestDay } = await import("@/modules/execution/planner");
    const before = await generatePlan(userA.id, { replacePending: true });
    const updated = await setRestDay(userA.id, true);
    expect(updated.isRestDay).toBe(true);
    const pending = await db.dailyPlanItem.count({ where: { planId: updated.id, done: false } });
    expect(pending).toBe(0);
    void before;
  });
});

describe("backup export", () => {
  it("exports JSON with checksum and no password hashes", async () => {
    const { json, checksum } = await exportBackup(userA.id);
    expect(json).toContain(`"userId": "${userA.id}"`);
    expect(json).not.toContain("passwordHash");
    expect(checksum).toMatch(/^[a-f0-9]{64}$/);
    const parsed = JSON.parse(json);
    expect(parsed.focusos).toBe(true);
    expect(Array.isArray(parsed.tasks)).toBe(true);
    // restoring own export into the same db must be a no-op (skipDuplicates)
    const res = await restoreBackup(userA.id, parsed);
    expect(Object.values(res.restored).every((n) => n === 0)).toBe(true);
  });
});

describe("reports", () => {
  it("builds a real report with independent indicators and warnings", async () => {
    const report = await buildReport(userA.id);
    expect(report.execution.progressPercent).toBeGreaterThanOrEqual(0);
    expect(report.time.focusMinutesWeek).toBeGreaterThanOrEqual(0);
    expect(report.warnings.length).toBeGreaterThanOrEqual(0);
    expect(report.finance.hasTransactions).toBe(false);
    // scores are not part of report — scoring engine sanity:
    expect(computeFinalScore({ revenue: 50, problemIntensity: 50, technicalFeasibility: 50, lowCapital: 50, automation: 50, customerReach: 50, testSpeed: 50, competitiveEdge: 50 }).finalScore).toBe(50);
  });
});
