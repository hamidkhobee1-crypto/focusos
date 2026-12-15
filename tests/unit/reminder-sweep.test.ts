/**
 * Unit — wave #76 scheduled reminder sweep («یادآور زمان‌بندی‌شده»):
 * the summary aggregation with injected fakes, quiet-hour respect from the
 * user's own stored prefs + timezone, per-user failure isolation, honest
 * truncation, and a real end-to-end pass (task rows → sweep → notification
 * rows with dedupe). Plus the deployment topology pins that lock the
 * two-phase cron heartbeat and the shared secret gate.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { db } from "@/lib/db";
import { hashPassword } from "@/lib/auth/password";
import {
  REMINDER_SWEEP_MAX_USERS,
  reminderCandidateWhere,
  runReminderSweep,
  type ReminderSweepCandidate,
  type ReminderSweepProfile,
} from "@/modules/notifications/sweep";
import { syncDeadlineReminders } from "@/modules/notifications/reminders";
import { SWEEP_SECRET_HEADER } from "@/modules/agent/sweep";

const ROOT = resolve(__dirname, "../..");

const NOT_QUIET_NOW = new Date("2026-12-16T12:00:00.000Z"); // hour 12 UTC — outside 23→6 defaults
const QUIET_NOW = new Date("2026-12-16T12:30:00.000Z"); // with prefs 12→14 UTC this IS quiet

describe("runReminderSweep with injected fakes", () => {
  const candidates: ReminderSweepCandidate[] = [
    { userId: "u-a" },
    { userId: "u-b" },
    { userId: "u-c" },
  ];

  function makeSync(createdByUser: Record<string, number> = {}) {
    const synced: string[] = [];
    const sync = async (userId: string) => {
      synced.push(userId);
      return { created: createdByUser[userId] ?? 0 };
    };
    return { synced, sync };
  }

  const awakeProfiles = (tz = "UTC"): Map<string, ReminderSweepProfile> =>
    new Map(candidates.map((c) => [c.userId, { timezone: tz, agentPrefs: null }]));

  it("counts synced users and real created rows honestly", async () => {
    const { sync, synced } = makeSync({ "u-a": 2, "u-b": 0, "u-c": 1 });
    const summary = await runReminderSweep({
      now: NOT_QUIET_NOW,
      sync,
      listCandidates: async () => candidates,
      countCandidates: async () => candidates.length,
      loadProfiles: async () => awakeProfiles(),
    });
    expect(summary.candidates).toBe(3);
    expect(summary.synced).toBe(3);
    expect(summary.remindersCreated).toBe(3); // 2 + 0 + 1 — real sums, no invention
    expect(summary.quietHoursSkipped).toBe(0);
    expect(summary.failures).toHaveLength(0);
    expect(summary.truncated).toBe(false);
    expect(summary.sweptAt).toBe("2026-12-16T12:00:00.000Z");
    expect(synced).toEqual(["u-a", "u-b", "u-c"]);
  });

  it("respects quiet hours from the user's own stored prefs + timezone", async () => {
    const { sync, synced } = makeSync();
    const profiles = new Map([
      ["u-a", { timezone: "UTC", agentPrefs: '{"quietStartHour":12,"quietEndHour":14}' }],
      ["u-b", { timezone: "UTC", agentPrefs: null }], // defaults 23→6 — hour 12 is awake
      ["u-c", { timezone: "Asia/Tehran", agentPrefs: '{"quietStartHour":12,"quietEndHour":14}' }], // 12 UTC ≠ 12 Tehran
    ]);
    const summary = await runReminderSweep({
      now: QUIET_NOW,
      sync,
      listCandidates: async () => candidates,
      countCandidates: async () => candidates.length,
      loadProfiles: async () => profiles,
    });
    expect(summary.quietHoursSkipped).toBe(1); // only u-a
    expect(summary.synced).toBe(2);
    expect(synced).toEqual(["u-b", "u-c"]);
  });

  it("isolates failures: one throwing user never aborts the others", async () => {
    const synced: string[] = [];
    const sync = async (userId: string) => {
      if (userId === "u-b") throw new Error("boom");
      synced.push(userId);
      return { created: 0 };
    };
    const summary = await runReminderSweep({
      now: NOT_QUIET_NOW,
      sync,
      listCandidates: async () => candidates,
      countCandidates: async () => candidates.length,
      loadProfiles: async () => awakeProfiles(),
    });
    expect(summary.synced).toBe(2);
    expect(summary.failures).toEqual([{ userId: "u-b", error: "boom" }]);
    expect(synced).toEqual(["u-a", "u-c"]);
  });

  it("reports truncation honestly when candidates exceed the bounded batch", async () => {
    const { sync } = makeSync();
    const summary = await runReminderSweep({
      now: NOT_QUIET_NOW,
      maxUsers: 2,
      sync,
      listCandidates: async () => candidates.slice(0, 2),
      countCandidates: async () => candidates.length,
      loadProfiles: async () => awakeProfiles(),
    });
    expect(summary.truncated).toBe(true);
    expect(summary.candidates).toBe(3);
    expect(summary.synced).toBe(2);
  });

  it("caps the batch at the documented default of 100 users", () => {
    expect(REMINDER_SWEEP_MAX_USERS).toBe(100);
  });

  it("the candidate window matches the reminder contract: 48h due-soon OR overdue, open statuses only", () => {
    const where = reminderCandidateWhere(NOT_QUIET_NOW.getTime());
    expect(JSON.stringify(where)).toContain("TODO");
    expect(JSON.stringify(where)).toContain("REVIEW");
    expect(JSON.stringify(where)).not.toContain("DONE");
    // upper bound = now + 48h
    const or = (where as { OR: { dueDate: { lte?: Date; lt?: Date; gte?: Date } }[] }).OR;
    expect(or[0].dueDate.lte?.toISOString()).toBe("2026-12-18T12:00:00.000Z");
    expect(or[0].dueDate.gte?.toISOString()).toBe("2026-12-16T12:00:00.000Z");
    expect(or[1].dueDate.lt?.toISOString()).toBe("2026-12-16T12:00:00.000Z");
  });
});

describe("reminder sweep end-to-end (real per-worker DB)", () => {
  let userId: string;
  let projectId: string;
  const taskIds: string[] = [];

  beforeAll(async () => {
    const user = await db.user.create({
      data: {
        email: `remind-sweep-${Date.now()}@focusos.local`,
        name: "Reminder Sweep Test",
        passwordHash: await hashPassword("Password123"),
        settings: { create: { timezone: "UTC" } }, // deterministic vs the fixed now
      },
    });
    userId = user.id;
    const project = await db.project.create({
      data: { userId, title: "پروژهٔ یادآور زمان‌بندی‌شده" },
    });
    projectId = project.id;
    const dueSoon = await db.task.create({
      data: {
        userId,
        projectId,
        title: "وظیفهٔ نزدیک به موعد",
        status: "IN_PROGRESS",
        dueDate: new Date(NOT_QUIET_NOW.getTime() + 20 * 3_600_000),
      },
    });
    const overdue = await db.task.create({
      data: {
        userId,
        projectId,
        title: "وظیفهٔ عقب‌افتاده",
        status: "BLOCKED",
        dueDate: new Date(NOT_QUIET_NOW.getTime() - 26 * 3_600_000),
      },
    });
    const done = await db.task.create({
      data: {
        userId,
        projectId,
        title: "وظیفهٔ انجام‌شده (هرگز مزاحم نیست)",
        status: "DONE",
        dueDate: new Date(NOT_QUIET_NOW.getTime() - 3 * 3_600_000),
      },
    });
    taskIds.push(dueSoon.id, overdue.id, done.id);
  });

  afterAll(async () => {
    await db.notification.deleteMany({ where: { userId } });
    await db.task.deleteMany({ where: { id: { in: taskIds } } });
    await db.project.deleteMany({ where: { id: projectId } });
    await db.user.deleteMany({ where: { id: userId } });
  });

  it("the sweep finds the user through their open tasks and materializes the reminders", async () => {
    const summary = await runReminderSweep({ now: NOT_QUIET_NOW });
    expect(summary.candidates).toBe(1); // this user only — DONE task never nominates anyone
    expect(summary.synced).toBe(1);
    expect(summary.remindersCreated).toBe(2); // due-soon + overdue, one each
    expect(summary.failures).toHaveLength(0);

    const rows = await db.notification.findMany({
      where: { userId, type: { in: ["TASK_DUE_SOON", "TASK_OVERDUE"] } },
    });
    const related = new Set(rows.map((row) => row.relatedId));
    expect(related).toContain(taskIds[0]);
    expect(related).toContain(taskIds[1]);
    expect(related.size).toBe(2); // the DONE task produced nothing
  });

  it("re-running the sweep creates nothing (dedupe holds on the scheduled path)", async () => {
    const summary = await runReminderSweep({ now: NOT_QUIET_NOW });
    expect(summary.remindersCreated).toBe(0);
    expect(summary.synced).toBe(1);
  });

  it("syncDeadlineReminders returns the honest created count", async () => {
    const again = await syncDeadlineReminders(userId, NOT_QUIET_NOW.getTime());
    expect(again).toEqual({ created: 0 });
  });
});

describe("deployment topology pins (wave #76)", () => {
  const worker = readFileSync(resolve(ROOT, "worker.ts"), "utf8");
  const sweepModule = readFileSync(resolve(ROOT, "src/modules/notifications/sweep.ts"), "utf8");
  const sweepRoute = readFileSync(
    resolve(ROOT, "src/app/api/notifications/sweep/route.ts"),
    "utf8"
  );
  const bellRoute = readFileSync(resolve(ROOT, "src/app/api/notifications/route.ts"), "utf8");
  const remindersModule = readFileSync(
    resolve(ROOT, "src/modules/notifications/reminders.ts"),
    "utf8"
  );

  it("worker.ts schedules BOTH heartbeat phases through one gate", () => {
    expect(worker).toContain('"/api/agent/sweep"');
    expect(worker).toContain('"/api/notifications/sweep"');
    expect(worker).toContain('"agent-sweep"');
    expect(worker).toContain('"reminder-sweep"');
    expect(worker).toContain(SWEEP_SECRET_HEADER);
  });

  it("the reminder sweep route reuses the same secret gate as the agent sweep", () => {
    expect(sweepRoute).toContain('from "@/modules/agent/sweep"');
    expect(sweepRoute).toContain("sweepSecretConfigured");
    expect(sweepRoute).toContain("sweepSecretMatches");
    expect(sweepRoute).toContain("SWEEP_NOT_CONFIGURED");
    expect(sweepRoute).toContain("SWEEP_UNAUTHORIZED");
    expect(sweepRoute).toContain('key: "notifications:sweep"');
  });

  it("the sweep summary is audited under the real action name", () => {
    expect(sweepModule).toContain('action: "notifications.sweep"');
  });

  it("the in-app bell path still syncs reminders (opening the bell remains a trigger)", () => {
    expect(bellRoute).toContain("syncDeadlineReminders");
  });

  it("the per-user sync keeps its never-throwing best-effort contract", () => {
    expect(remindersModule).toContain("Promise<{ created: number }>");
    expect(remindersModule).toContain("return { created: 0 }");
  });
});
