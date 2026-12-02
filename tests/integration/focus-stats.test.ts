/**
 * Integration — Phase C focus overview: real DB, real sessions, real time
 * entries. The focus page stats must match the reports module definition
 * (Asia/Tehran day, Saturday-start week) and abandoned sessions must never
 * carry minutes. Backward compatibility: GET /api/focus keeps returning
 * `session` (null when idle) — stats/recent are additive.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { hashPassword } from "@/lib/auth/password";
import { currentFocus, focusOverview } from "@/modules/execution/focus";
import { startOfDayInTz } from "@/lib/time";

let userA: { id: string; email: string };
let userB: { id: string; email: string };
let completedSessionId: string;
let abandonedSessionId: string;
let emailCounter = 0;

async function makeUser(name: string) {
  const email = `test-${Date.now()}-${emailCounter++}-${name}@focusos.local`;
  return db.user.create({
    data: {
      email,
      name: `User ${name}`,
      passwordHash: await hashPassword("Password123"),
      settings: { create: { timezone: "Asia/Tehran", dailyCapacityMinutes: 180 } },
    },
    include: { settings: true },
  });
}

beforeAll(async () => {
  userA = await makeUser("focusA");
  userB = await makeUser("focusB");

  const project = await db.project.create({
    data: { userId: userA.id, title: "پروژه تمرکز", role: "MAIN", status: "ACTIVE" },
  });
  const task = await db.task.create({
    data: {
      userId: userA.id,
      projectId: project.id,
      title: "پیاده‌سازی آمار تمرکز",
      estimatedMinutes: 60,
      acceptanceCriteria: "آمار واقعی نمایش داده شود",
    },
  });

  // Anchor inside "today" in Asia/Tehran even when the suite runs near midnight:
  // at least one hour after the Tehran day started.
  const todayStart = startOfDayInTz("Asia/Tehran");
  const base = Math.max(todayStart.getTime() + 3_600_000, Date.now() - 5 * 60_000);

  // COMPLETED: started +0, ended +25 min — the same outcome stopFocus produces.
  const started = new Date(base);
  const ended = new Date(base + 25 * 60_000);
  completedSessionId = (
    await db.focusSession.create({
      data: {
        userId: userA.id,
        taskId: task.id,
        plannedMinutes: 25,
        startedAt: started,
        endedAt: ended,
        status: "COMPLETED",
        result: "پیش‌نویس آمار تمرکز نوشته شد",
        notes: "",
      },
    })
  ).id;
  await db.timeEntry.create({
    data: {
      userId: userA.id,
      taskId: task.id,
      projectId: project.id,
      minutes: 25,
      startedAt: started,
      endedAt: ended,
      source: "FOCUS",
      note: "",
    },
  });

  // ABANDONED 15 minutes later: no TimeEntry is ever created (honest rule).
  abandonedSessionId = (
    await db.focusSession.create({
      data: {
        userId: userA.id,
        taskId: task.id,
        plannedMinutes: 25,
        startedAt: new Date(base + 15 * 60_000),
        endedAt: new Date(base + 20 * 60_000),
        status: "ABANDONED",
        result: "",
        notes: "",
      },
    })
  ).id;
});

describe("Phase C — focus overview (real stats + history)", () => {
  it("counts today's real focus minutes from TimeEntries (same definition as reports)", async () => {
    const { stats } = await focusOverview(userA.id);
    expect(stats.todayMinutes).toBeGreaterThanOrEqual(25);
    expect(stats.weekMinutes).toBeGreaterThanOrEqual(stats.todayMinutes);
  });

  it("counts completed and abandoned sessions separately and honestly", async () => {
    const { stats } = await focusOverview(userA.id);
    expect(stats.todayCompletedSessions).toBe(1);
    expect(stats.todayAbandonedSessions).toBe(1);
  });

  it("recent history shows real minutes for COMPLETED and none for ABANDONED", async () => {
    const { recent } = await focusOverview(userA.id);
    expect(recent.length).toBe(2);

    const completed = recent.find((s) => s.id === completedSessionId);
    const abandoned = recent.find((s) => s.id === abandonedSessionId);
    expect(completed).toBeTruthy();
    expect(abandoned).toBeTruthy();

    expect(completed!.status).toBe("COMPLETED");
    expect(completed!.minutes).toBe(25);
    expect(completed!.result).toBe("پیش‌نویس آمار تمرکز نوشته شد");
    expect(completed!.taskTitle).toBe("پیاده‌سازی آمار تمرکز");
    expect(completed!.plannedMinutes).toBe(25);

    expect(abandoned!.status).toBe("ABANDONED");
    expect(abandoned!.minutes).toBeNull();
    expect(abandoned!.result).toBeNull();

    // Ordered most-recent-first: the abandoned session started later.
    expect(recent[0].id).toBe(abandonedSessionId);
  });

  it("stays backward compatible: currentFocus is null when idle (session-only consumers keep working)", async () => {
    const session = await currentFocus(userA.id);
    expect(session).toBeNull();
  });

  it("user isolation: another user sees zero stats and empty history", async () => {
    const { stats, recent } = await focusOverview(userB.id);
    expect(stats.todayMinutes).toBe(0);
    expect(stats.weekMinutes).toBe(0);
    expect(stats.todayCompletedSessions).toBe(0);
    expect(stats.todayAbandonedSessions).toBe(0);
    expect(recent).toHaveLength(0);
  });
});
