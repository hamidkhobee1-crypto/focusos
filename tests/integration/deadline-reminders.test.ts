/**
 * Integration tests — decision #43 deadline reminders:
 *  - a task due within 48h produces exactly ONE TASK_DUE_SOON notification
 *  - an overdue open task produces exactly ONE TASK_OVERDUE notification
 *  - done/cancelled tasks never nag
 *  - re-running the sync never duplicates (relatedId dedupe)
 *  - the per-sync cap (5) bounds a burst of due tasks
 */
import { beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { hashPassword } from "@/lib/auth/password";
import {
  MAX_REMINDERS_PER_SYNC,
  syncDeadlineReminders,
} from "@/modules/notifications/reminders";

let userId: string;
let projectId: string;
const now = Date.now();
const HOUR = 3_600_000;

beforeAll(async () => {
  const user = await db.user.create({
    data: {
      email: `remind-${Date.now()}@focusos.local`,
      name: "Reminder Test",
      passwordHash: await hashPassword("Password123"),
      settings: { create: {} },
    },
  });
  userId = user.id;
  const project = await db.project.create({
    data: { userId, title: "پروژهٔ یادآور", status: "ACTIVE", role: "MAIN" },
  });
  projectId = project.id;
});

async function makeTask(title: string, opts: { due?: Date; status?: string } = {}) {
  return db.task.create({
    data: {
      userId,
      projectId,
      title,
      status: opts.status ?? "TODO",
      dueDate: opts.due ?? null,
    },
  });
}

describe("syncDeadlineReminders", () => {
  it("creates one due-soon + one overdue reminder, then never duplicates", async () => {
    const dueTask = await makeTask("وظیفهٔ موعد نزدیک", { due: new Date(now + 2 * HOUR) });
    const overdueTask = await makeTask("وظیفهٔ عقب‌افتاده", { due: new Date(now - 1 * HOUR) });

    await syncDeadlineReminders(userId, now);
    let rows = await db.notification.findMany({ where: { userId, relatedId: dueTask.id } });
    expect(rows.length).toBe(1);
    expect(rows[0]!.type).toBe("TASK_DUE_SOON");
    expect(rows[0]!.body).toContain("وظیفهٔ موعد نزدیک");

    const overdueRows = await db.notification.findMany({ where: { userId, relatedId: overdueTask.id } });
    expect(overdueRows.length).toBe(1);
    expect(overdueRows[0]!.type).toBe("TASK_OVERDUE");

    // Idempotent: a second sync (the bell's next poll) must add nothing.
    await syncDeadlineReminders(userId, now);
    await syncDeadlineReminders(userId, now);
    rows = await db.notification.findMany({ where: { userId, relatedId: dueTask.id } });
    expect(rows.length).toBe(1);
    expect(await db.notification.count({ where: { userId, type: { in: ["TASK_DUE_SOON", "TASK_OVERDUE"] } } })).toBe(2);
  });

  it("skips done and cancelled tasks", async () => {
    await makeTask("وظیفهٔ تمام‌شده", { due: new Date(now - 2 * HOUR), status: "DONE" });
    await makeTask("وظیفهٔ لغوشده", { due: new Date(now + HOUR), status: "CANCELLED" });
    await syncDeadlineReminders(userId, now + 60_000);
    const titles = (await db.notification.findMany({ where: { userId, type: { in: ["TASK_DUE_SOON", "TASK_OVERDUE"] } } })).map(
      (n) => n.body
    );
    expect(titles.join(" ")).not.toContain("وظیفهٔ تمام‌شده");
    expect(titles.join(" ")).not.toContain("وظیفهٔ لغوشده");
  });

  it("caps fresh reminders per sync at the documented ceiling", async () => {
    // Fresh user → clean cap measurement.
    const capUser = await db.user.create({
      data: {
        email: `remind-cap-${Date.now()}@focusos.local`,
        name: "Reminder Cap",
        passwordHash: await hashPassword("Password123"),
        settings: { create: {} },
      },
    });
    const capProject = await db.project.create({
      data: { userId: capUser.id, title: "پروژهٔ سقف", status: "ACTIVE", role: "MAIN" },
    });
    for (let i = 0; i < MAX_REMINDERS_PER_SYNC + 3; i++) {
      await db.task.create({
        data: {
          userId: capUser.id,
          projectId: capProject.id,
          title: `وظیفهٔ موعددار ${i}`,
          status: "TODO",
          dueDate: new Date(now + (i + 1) * HOUR),
        },
      });
    }
    await syncDeadlineReminders(capUser.id, now);
    const created = await db.notification.count({
      where: { userId: capUser.id, type: "TASK_DUE_SOON" },
    });
    expect(created).toBe(MAX_REMINDERS_PER_SYNC);
    // The remaining tasks get their turn on a later sync (bounded, not lost).
    await syncDeadlineReminders(capUser.id, now + 5_000);
    const total = await db.notification.count({
      where: { userId: capUser.id, type: "TASK_DUE_SOON" },
    });
    expect(total).toBeGreaterThan(created);
    expect(total).toBeLessThanOrEqual(MAX_REMINDERS_PER_SYNC + 3);
  });

  it("never throws even when its queries cannot run (best-effort)", async () => {
    // Empty user id: no rows match; the contract is «resolves, not rejects»,
    // and since wave #76 the answer also carries the honest created count —
    // zero here, never a fabricated number.
    await expect(syncDeadlineReminders("", now)).resolves.toEqual({ created: 0 });
  });
});
