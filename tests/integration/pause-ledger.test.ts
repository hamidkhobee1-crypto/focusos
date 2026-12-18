/**
 * Integration — wave #80: «دفتر توقف‌ها» (Pause Intelligence — the Recovery
 * Engine), the honest answer to the owner's product review. Real-DB flows:
 *
 *   1. createTaskPause → task BLOCKED + OPEN record (backend-enforced reason
 *      — the review's explicit "backend, not a hidden button" demand).
 *   2. interruptFocus → session ABANDONED, ZERO TimeEntries (the honest
 *      money rule is untouched) + the ledger record linked to the session.
 *   3. Resolutions map to REAL task transitions: RESUMED → IN_PROGRESS,
 *      RESCHEDULED → TODO (+ fresh dueDate), CANCELLED → CANCELLED.
 *   4. The invariant: an OPEN record NEVER outlives a closed task — the real
 *      completion flow auto-resolves as COMPLETED (and the completion rule
 *      itself — acceptance criteria, checklist — is never bypassed).
 *   5. Stale-pause reminders: a record past PAUSE_STALE_HOURS nudges ONCE
 *      (dedupe on relatedId), a fresh record stays silent, a resolved record
 *      is never nagged — and the sweep's candidate query gains the ledger
 *      branch so the 2h heartbeat finds pause-only users.
 *   6. The recovery metrics block on the report is honest arithmetic: a
 *      rate with no denominator is null, never a fabricated percentage.
 *   7. Source pins: the abandon route REQUIRES the structured body; the
 *      tasks PATCH route enforces the pause fields server-side.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { db } from "@/lib/db";
import { ApiError } from "@/lib/api/api-error";
import { hashPassword } from "@/lib/auth/password";
import { createTaskPause, interruptFocus, resolvePause } from "@/modules/execution/pauses";
import { completeTask } from "@/modules/execution/tasks";
import { startFocus } from "@/modules/execution/focus";
import {
  PAUSE_STALE_HOURS,
  syncStalePauseReminders,
} from "@/modules/notifications/reminders";
import { reminderCandidateWhere } from "@/modules/notifications/sweep";
import { buildReport } from "@/modules/reports/summary";

const ROOT = resolve(__dirname, "../..");

let A: { id: string };
let B: { id: string };

beforeAll(async () => {
  const stamp = Date.now();
  A = await db.user.create({
    data: {
      email: `pauses-a-${stamp}@test.local`,
      name: "Pause User A",
      passwordHash: await hashPassword(`pause-pass-${stamp}a1`),
    },
  });
  B = await db.user.create({
    data: {
      email: `pauses-b-${stamp}@test.local`,
      name: "Pause User B",
      passwordHash: await hashPassword(`pause-pass-${stamp}b1`),
    },
  });
});

async function makeTask(userId: string, title: string, status = "TODO") {
  const project = await db.project.create({
    data: { userId, title: `پروژهٔ ${title}`, role: "MAIN", status: "ACTIVE" },
  });
  return db.task.create({
    data: { userId, projectId: project.id, title, status, estimatedMinutes: 30 },
  });
}

const REASON = { category: "TECHNICAL" as const, reason: "وابستگی به سرویس بیرونی", nextAction: "بعد از رفع مشکل، از سر بگیر" };

describe("دفتر توقف‌ها — the pause ledger (real DB)", () => {
  it("pausing a task goes BLOCKED with an OPEN record — and rejects an empty reason", async () => {
    const task = await makeTask(A.id, "وظیفهٔ متوقف‌شدنی");
    const record = await createTaskPause(A.id, task.id, REASON);
    expect(record.kind).toBe("TASK_PAUSE");
    expect(record.resolvedAt).toBeNull();
    expect(record.pausedMinutes).toBeNull();
    const updated = await db.task.findUniqueOrThrow({ where: { id: task.id } });
    expect(updated.status).toBe("BLOCKED");
    // The honest rejection: a pause without a reason is never recorded.
    await expect(
      createTaskPause(A.id, task.id, { category: "OTHER", reason: "  ", nextAction: "x" })
    ).rejects.toMatchObject({ status: 400, code: "PAUSE_REASON_REQUIRED" } as ApiError);
    // Ownership: B cannot pause A's task.
    await expect(createTaskPause(B.id, task.id, REASON)).rejects.toMatchObject({
      status: 404,
    } as ApiError);
  });

  it("interruptFocus abandons the session, writes NO time entry, and links the record", async () => {
    const task = await makeTask(A.id, "وظیفهٔ جلسهٔ وقفه‌دار");
    await startFocus(A.id, task.id, 25);
    const record = await interruptFocus(A.id, {
      category: "PERSONAL",
      reason: "موضوع فوری شخصی",
      nextAction: "بعد از حل موضوع، جلسهٔ جدید",
    });
    expect(record.kind).toBe("FOCUS_INTERRUPT");
    expect(record.focusSessionId).not.toBeNull();
    // The honest money rule: abandoned sessions NEVER count time.
    const entries = await db.timeEntry.count({ where: { taskId: task.id } });
    expect(entries).toBe(0);
    const session = await db.focusSession.findUniqueOrThrow({
      where: { id: record.focusSessionId! },
    });
    expect(session.status).toBe("ABANDONED");
    // No active session left: a second interrupt is an honest 409.
    await expect(interruptFocus(A.id, REASON)).rejects.toMatchObject({
      status: 409,
      code: "NO_ACTIVE_SESSION",
    } as ApiError);
  });

  it("RESUMED returns the task to IN_PROGRESS; RESCHEDULED goes TODO with a fresh dueDate", async () => {
    const task = await makeTask(A.id, "وظیفهٔ مسیر بازگشت");
    const record = await createTaskPause(A.id, task.id, REASON);
    const resumed = await resolvePause(A.id, record.id, { resolution: "RESUMED" });
    expect(resumed.resolution).toBe("RESUMED");
    expect(resumed.pausedMinutes).toBeGreaterThanOrEqual(0);
    expect((await db.task.findUniqueOrThrow({ where: { id: task.id } })).status).toBe("IN_PROGRESS");
    // Re-pause, then reschedule with a fresh dueDate — a real transition.
    const record2 = await createTaskPause(A.id, task.id, REASON);
    const due = new Date(Date.now() + 3 * 86_400_000);
    const rescheduled = await resolvePause(A.id, record2.id, {
      resolution: "RESCHEDULED",
      dueDate: due.toISOString(),
    });
    expect(rescheduled.resolution).toBe("RESCHEDULED");
    const reloaded = await db.task.findUniqueOrThrow({ where: { id: task.id } });
    expect(reloaded.status).toBe("TODO");
    expect(reloaded.dueDate?.getDate()).toBe(due.getDate());
    // Resolving twice is an honest 409 — the ledger never rewrites history.
    await expect(resolvePause(A.id, record.id, { resolution: "RESUMED" })).rejects.toMatchObject({
      status: 409,
      code: "ALREADY_RESOLVED",
    } as ApiError);
  });

  it("CANCELLED resolution cancels the task; ownership of the record is per-user", async () => {
    const task = await makeTask(A.id, "وظیفهٔ لغوشدنی");
    const record = await createTaskPause(A.id, task.id, REASON);
    await resolvePause(A.id, record.id, { resolution: "CANCELLED" });
    expect((await db.task.findUniqueOrThrow({ where: { id: task.id } })).status).toBe("CANCELLED");
    const task2 = await makeTask(A.id, "وظیفهٔ لغوشدنی دوم");
    const record2 = await createTaskPause(A.id, task2.id, REASON);
    await expect(resolvePause(B.id, record2.id, { resolution: "RESUMED" })).rejects.toMatchObject({
      status: 404,
    } as ApiError);
  });

  it("the real completion flow auto-resolves OPEN records — and is never bypassed by them", async () => {
    const task = await makeTask(A.id, "وظیفهٔ تکمیل‌شدنی با توقف باز");
    const record = await createTaskPause(A.id, task.id, REASON);
    // The completion rule stands: no acceptance criteria → honest 400.
    await expect(completeTask(A.id, task.id)).rejects.toMatchObject({
      status: 400,
      code: "ACCEPTANCE_MISSING",
    } as ApiError);
    await db.task.update({
      where: { id: task.id },
      data: { acceptanceCriteria: "خروجی واقعی ثبت شده باشد" },
    });
    await completeTask(A.id, task.id);
    const resolved = await db.pauseRecord.findUniqueOrThrow({ where: { id: record.id } });
    expect(resolved.resolvedAt).not.toBeNull();
    expect(resolved.resolution).toBe("COMPLETED");
    expect((await db.task.findUniqueOrThrow({ where: { id: task.id } })).status).toBe("DONE");
  });
});

describe("stale-pause reminders — the «تعیین تکلیف» nudge (real DB)", () => {
  it("a stale OPEN pause nudges ONCE; a fresh record stays silent; resolving silences it", async () => {
    const task = await makeTask(A.id, "وظیفهٔ فرسوده");
    const stale = await db.pauseRecord.create({
      data: {
        userId: A.id,
        taskId: task.id,
        projectId: task.projectId,
        kind: "TASK_PAUSE",
        category: "OTHER",
        reason: "دلیل ثبت‌شدهٔ توقف فرسوده",
        nextAction: "تعیین تکلیف",
        pausedAt: new Date(Date.now() - (PAUSE_STALE_HOURS + 5) * 3_600_000),
      },
    });
    const first = await syncStalePauseReminders(A.id);
    expect(first.created).toBe(1);
    // Idempotent: the same heartbeat again creates NOTHING (dedupe).
    const second = await syncStalePauseReminders(A.id);
    expect(second.created).toBe(0);
    const notification = await db.notification.findFirstOrThrow({
      where: { userId: A.id, type: "PAUSE_STALE", relatedId: stale.id },
    });
    // Wave #86 — the pause ledger is the second tab of /adaptive.
      expect(notification.linkUrl).toBe("/adaptive?tab=pauses");
    expect(notification.body).toContain("دلیل ثبت‌شدهٔ توقف فرسوده");
    // A FRESH record is never nagged.
    const task2 = await makeTask(A.id, "وظیفهٔ تازه");
    const fresh = await createTaskPause(A.id, task2.id, REASON);
    expect((await db.pauseRecord.findUniqueOrThrow({ where: { id: fresh.id } })).pausedAt.getTime()).toBeGreaterThan(
      Date.now() - PAUSE_STALE_HOURS * 3_600_000
    );
    const before = await db.notification.count({ where: { userId: A.id, type: "PAUSE_STALE" } });
    await syncStalePauseReminders(A.id);
    expect(await db.notification.count({ where: { userId: A.id, type: "PAUSE_STALE" } })).toBe(before);
    // Resolving silences the nudge forever: a re-pause is a NEW record.
    await resolvePause(A.id, stale.id, { resolution: "RESUMED" });
    const after = await db.notification.count({ where: { userId: A.id, type: "PAUSE_STALE" } });
    await syncStalePauseReminders(A.id);
    expect(await db.notification.count({ where: { userId: A.id, type: "PAUSE_STALE" } })).toBe(after);
  });

  it("the sweep candidate query gains the pause branch — a pause-only user is a candidate", () => {
    const where = reminderCandidateWhere(Date.now());
    expect(where.OR).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          pauseRecords: {
            some: { resolvedAt: null, pausedAt: { lt: expect.any(Date) } },
          },
        }),
      ])
    );
  });

  it("the recovery metrics block stays honest — null when there is no denominator", async () => {
    // User B has NO pauses and NO completed sessions → rate and average null.
    const empty = await buildReport(B.id);
    expect(empty.recovery.openPauses).toBe(0);
    expect(empty.recovery.interruptionRate).toBeNull();
    expect(empty.recovery.avgRecoveryHours).toBeNull();
    expect(empty.recovery.planAccuracyRatio).toBeNull();
    // User A has resolved records → the average exists over REAL rows only.
    const report = await buildReport(A.id);
    expect(report.recovery.openPauses).toBe(await db.pauseRecord.count({ where: { userId: A.id, resolvedAt: null } }));
    expect(report.recovery.weekInterruptions).toBeGreaterThanOrEqual(0);
    // avgRecoveryHours: present only when at least one resolved record exists.
    const resolvedCount = await db.pauseRecord.count({
      where: { userId: A.id, resolvedAt: { not: null } },
    });
    if (resolvedCount > 0) {
      expect(report.recovery.avgRecoveryHours).not.toBeNull();
      expect(report.recovery.recoverySampleSize).toBeGreaterThan(0);
    } else {
      expect(report.recovery.avgRecoveryHours).toBeNull();
    }
  });
});

describe("wave-80 source pins (backend enforcement, not hidden buttons)", () => {
  const abandonRoute = readFileSync(
    resolve(ROOT, "src/app/api/focus/abandon/route.ts"),
    "utf8"
  );
  const tasksRoute = readFileSync(resolve(ROOT, "src/app/api/tasks/[id]/route.ts"), "utf8");
  const schemas = readFileSync(resolve(ROOT, "src/lib/validation/schemas.ts"), "utf8");

  it("the abandon route REQUIRES category+reason+nextAction (400 otherwise)", () => {
    expect(abandonRoute).toContain("PAUSE_FIELDS_REQUIRED");
    expect(abandonRoute).toContain("abandonSchema");
    // The old no-body call site must be gone.
    expect(abandonRoute).not.toContain("abandonFocus");
  });

  it("the tasks PATCH route enforces the pause fields server-side for BLOCKED", () => {
    expect(tasksRoute).toContain("PAUSE_FIELDS_REQUIRED");
    expect(tasksRoute).toContain("tx.pauseRecord.create");
    expect(tasksRoute).toContain("autoResolveForTask");
  });

  it("the update schema carries the three optional pause fields (route adds the requirement)", () => {
    expect(schemas).toContain("pauseCategory");
    expect(schemas).toContain("pauseReason");
    expect(schemas).toContain("pauseNextAction");
  });

  it("the notification type registry knows PAUSE_STALE", () => {
    const lib = readFileSync(resolve(ROOT, "src/lib/notifications.ts"), "utf8");
    expect(lib).toContain('"PAUSE_STALE"');
    expect(lib).toContain("pauseStaleNotification");
  });
});
