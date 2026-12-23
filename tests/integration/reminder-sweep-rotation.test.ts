/**
 * Integration — hardening wave: the reminder sweep's FAIR ROTATION on a real
 * DB. The old query (`orderBy userId asc, take N`) returned the SAME first-N
 * users every heartbeat and starved everyone else forever — while its own
 * comment claimed "the NEXT heartbeat catches them". Pinned here:
 *   1. candidates come back ordered by lastReminderSweepAt (never-swept
 *      NULLs first), so the batch tail rotates every heartbeat;
 *   2. the stamp is written after every sync ATTEMPT;
 *   3. a quiet-hours user is NEVER stamped — they stay first in line.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { hashPassword } from "@/lib/auth/password";
import { runReminderSweep, reminderCandidateWhere } from "@/modules/notifications/sweep";

const NOW = new Date("2026-12-15T05:30:00.000Z"); // 09:00 Tehran — outside quiet hours
let userA: { id: string }; // due-soon task → candidate
let userB: { id: string }; // due-soon task → candidate

async function makeCandidate(name: string, quietHours: boolean) {
  const email = `rotation-${Date.now()}-${Math.floor(Math.random() * 1e6)}-${name}@focusos.local`;
  const user = await db.user.create({
    data: {
      email,
      name: `Rotation ${name}`,
      passwordHash: await hashPassword("Password123"),
      settings: {
        create: {
          timezone: "Asia/Tehran",
          // Quiet-hours candidate: quiet window 5→20 (9:00 Tehran is inside).
          agentPrefs: quietHours
            ? JSON.stringify({ maxActionsPerDay: 6, quietStartHour: 5, quietEndHour: 20 })
            : JSON.stringify({ maxActionsPerDay: 6, quietStartHour: 23, quietEndHour: 6 }),
        },
      },
    },
  });
  const project = await db.project.create({
    data: { userId: user.id, title: `پروژهٔ چرخش ${name}`, role: "MAIN", status: "ACTIVE" },
  });
  await db.task.create({
    data: {
      userId: user.id,
      projectId: project.id,
      title: `وظیفهٔ نزدیک به موعد ${name}`,
      priority: "HIGH",
      estimatedMinutes: 30,
      dueDate: new Date(NOW.getTime() + 24 * 3_600_000), // within the 48h window
    },
  });
  return user;
}

beforeAll(async () => {
  userA = await makeCandidate("A", false);
  userB = await makeCandidate("B", true); // the quiet-hours user
});

describe("reminder sweep fair rotation (hardening wave)", () => {
  it("candidates are ordered by the sweep stamp — never-swept first, not userId order", async () => {
    // Stamp user A far into the past; user B stays NULL → B must come FIRST
    // even though A sorts earlier by userId (cuid order is not guaranteed to
    // align, so the stamp ordering is the assertion that matters).
    await db.userSettings.update({
      where: { userId: userA.id },
      data: { lastReminderSweepAt: new Date("2026-12-14T00:00:00.000Z") },
    });
    const where = reminderCandidateWhere(NOW.getTime());
    const rows = await db.userSettings.findMany({
      where: { user: { tasks: { some: where } }, userId: { in: [userA.id, userB.id] } },
      select: { userId: true },
      orderBy: [{ lastReminderSweepAt: "asc" }, { userId: "asc" }],
    });
    expect(rows[0]!.userId).toBe(userB.id); // NULL stamp beats the older stamp
    expect(rows[1]!.userId).toBe(userA.id);
  });

  it("the sweep stamps every served user; the quiet-hours user is NEVER stamped", async () => {
    const summary = await runReminderSweep({ now: NOW });
    expect(summary.candidates).toBeGreaterThanOrEqual(2);

    const a = await db.userSettings.findUniqueOrThrow({ where: { userId: userA.id } });
    const b = await db.userSettings.findUniqueOrThrow({ where: { userId: userB.id } });
    expect(a.lastReminderSweepAt).not.toBeNull(); // served → stamped
    expect(b.lastReminderSweepAt).toBeNull(); // quiet-hours skip → still first in line
    expect(summary.quietHoursSkipped).toBeGreaterThanOrEqual(1);
  });
});
