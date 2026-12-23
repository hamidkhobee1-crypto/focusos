/**
 * Integration — per-user agent tick lease + kill-during-tick fuse (security
 * audit fixes) on a real DB.
 *
 * The old engine serialized NOTHING between concurrent heartbeats for the
 * SAME user: a page poll and the scheduled sweep could both read
 * planItems === 0 and both write PLAN_ENSURED items, and the kill switch
 * could not stop a tick that had already passed its settings read.
 *
 * Pinned here through the REAL engine on the REAL database:
 *  1. a held fresh lease → the concurrent tick returns honest leaseBusy,
 *     zero auto-actions, zero rows written;
 *  2. a stale (TTL-expired) lease is taken over — no permanent lockout;
 *  3. sequential ticks never duplicate plan items (the second sees a
 *     non-empty plan and does nothing);
 *  4. a tick that started BEFORE the kill (stale settings snapshot, exactly
 *     what the route passes) aborts at the fresh fuse re-check — no plan, no
 *     deadline notification, and the FRESH kill reason travels back;
 *  5. the lease is always released after a completed tick;
 *  6. the emergency kill frees a held lease slot immediately.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { hashPassword } from "@/lib/auth/password";
import { agentTick } from "@/modules/agent/engine";
import { killAgent } from "@/modules/agent/service";

let user: { id: string; email: string };
let projectId: string;
let taskA: { id: string };
let taskOverdue: { id: string };

const TODAY = "2026-12-15";
const TZ = "Asia/Tehran";
const NOW = new Date("2026-12-15T05:30:00.000Z"); // 09:00 Tehran — working hours

async function makePilotUser(name: string) {
  const email = `lease-${Date.now()}-${Math.floor(Math.random() * 1e6)}-${name}@focusos.local`;
  return db.user.create({
    data: {
      email,
      name: `Lease ${name}`,
      passwordHash: await hashPassword("Password123"),
      settings: { create: { timezone: TZ, dailyCapacityMinutes: 180, agentMode: "PILOT" } },
    },
    include: { settings: true },
  });
}

beforeAll(async () => {
  user = await makePilotUser("U");
  projectId = (
    await db.project.create({
      data: { userId: user.id, title: "پروژه اجاره", role: "MAIN", status: "ACTIVE" },
    })
  ).id;
  taskA = await db.task.create({
    data: { userId: user.id, projectId, title: "کار اول", priority: "HIGH", estimatedMinutes: 40 },
  });
  taskOverdue = await db.task.create({
    data: {
      userId: user.id,
      projectId,
      title: "کار عقب‌افتاده",
      priority: "CRITICAL",
      estimatedMinutes: 25,
      dueDate: new Date("2026-12-10T00:00:00.000Z"),
    },
  });
});

describe("per-user tick lease", () => {
  it("a held fresh lease makes the concurrent tick honestly leaseBusy — nothing written", async () => {
    // Simulate an in-flight tick holding the lease at exactly NOW.
    await db.userSettings.update({
      where: { userId: user.id },
      data: { agentTickLeaseAt: NOW },
    });
    const result = await agentTick(user.id, { tz: TZ, todayIso: TODAY, now: NOW });
    expect(result.skipped.leaseBusy).toBe(true);
    expect(result.autoActions).toHaveLength(0);
    expect(result.recommendations).toHaveLength(0);
    expect(result.killed).toBe(false);
    // No plan, no items, no deadline notification, no counter write.
    const plan = await db.dailyPlan.findUnique({ where: { userId_date: { userId: user.id, date: TODAY } } });
    expect(plan).toBeNull();
    const notif = await db.notification.findFirst({
      where: { userId: user.id, relatedId: `agent-deadline-${TODAY}` },
    });
    expect(notif).toBeNull();
    const settings = await db.userSettings.findUniqueOrThrow({ where: { userId: user.id } });
    expect(settings.agentActionsCount).toBe(0);
  });

  it("a TTL-expired lease is taken over — an abandoned tick never locks the user out", async () => {
    const stale = new Date(NOW.getTime() - 121_000); // beyond the 120s TTL
    await db.userSettings.update({
      where: { userId: user.id },
      data: { agentTickLeaseAt: stale },
    });
    const result = await agentTick(user.id, { tz: TZ, todayIso: TODAY, now: NOW });
    expect(result.skipped.leaseBusy).toBe(false);
    expect(result.autoActions.map((a) => a.type)).toEqual(["PLAN_ENSURED", "DEADLINE_WARNING"]);
    const plan = await db.dailyPlan.findUniqueOrThrow({
      where: { userId_date: { userId: user.id, date: TODAY } },
      include: { items: true },
    });
    expect(plan.items.length).toBeGreaterThan(0);
    // Exactly ONE item per suggested task — no duplicates from any race.
    const taskIds = plan.items.map((i) => i.taskId);
    expect(new Set(taskIds).size).toBe(taskIds.length);
  });

  it("sequential ticks never duplicate plan items", async () => {
    const again = await agentTick(user.id, { tz: TZ, todayIso: TODAY, now: new Date(NOW.getTime() + 61_000) });
    expect(again.skipped.leaseBusy).toBe(false);
    expect(again.autoActions).toHaveLength(0); // plan already exists — honest no-op
    const plan = await db.dailyPlan.findUniqueOrThrow({
      where: { userId_date: { userId: user.id, date: TODAY } },
      include: { items: true },
    });
    const first = await agentTick(user.id, { tz: TZ, todayIso: TODAY, now: new Date(NOW.getTime() + 122_000) });
    expect(first.autoActions).toHaveLength(0);
    const planAfter = await db.dailyPlan.findUniqueOrThrow({
      where: { userId_date: { userId: user.id, date: TODAY } },
      include: { items: true },
    });
    expect(planAfter.items.length).toBe(plan.items.length);
  });

  it("the lease is released after a completed tick", async () => {
    const settings = await db.userSettings.findUniqueOrThrow({ where: { userId: user.id } });
    expect(settings.agentTickLeaseAt).toBeNull();
  });

  it("the emergency kill frees a held lease slot immediately", async () => {
    await db.userSettings.update({
      where: { userId: user.id },
      data: { agentTickLeaseAt: NOW },
    });
    await killAgent(user.id, undefined, "127.0.0.1");
    const settings = await db.userSettings.findUniqueOrThrow({ where: { userId: user.id } });
    expect(settings.agentTickLeaseAt).toBeNull();
    expect(settings.agentKilledAt).not.toBeNull();
  });
});

describe("kill-during-tick fuse re-check", () => {
  it("a tick that started before the kill aborts on the FRESH fuse — zero writes, fresh reason", async () => {
    const killer = await makePilotUser("K");
    const killerProjectId = (
      await db.project.create({
        data: { userId: killer.id, title: "پروژه قربانی", role: "MAIN", status: "ACTIVE" },
      })
    ).id;
    await db.task.create({
      data: {
        userId: killer.id,
        projectId: killerProjectId,
        title: "کار عقب‌افتادهٔ قربانی",
        priority: "CRITICAL",
        estimatedMinutes: 30,
        dueDate: new Date("2026-12-10T00:00:00.000Z"),
      },
    });
    // The route passes the settings row it read one roundtrip earlier — here
    // that snapshot predates the kill (agentKilledAt: null), exactly the
    // in-flight-tick window the old engine could not close.
    const staleSnapshot = await db.userSettings.findUniqueOrThrow({ where: { userId: killer.id } });
    await killAgent(killer.id, "توقف فوری از کنسول", "127.0.0.1");

    const result = await agentTick(killer.id, { tz: TZ, todayIso: TODAY, now: NOW, settings: staleSnapshot });

    expect(result.killed).toBe(true);
    expect(result.mode).toBe("OFF");
    expect(result.killReason).toBe("توقف فوری از کنسول"); // FRESH reason, not the stale snapshot's ""
    expect(result.autoActions).toHaveLength(0);
    // Not a single write escaped: no plan, no items, no deadline notification.
    const plan = await db.dailyPlan.findUnique({ where: { userId_date: { userId: killer.id, date: TODAY } } });
    expect(plan).toBeNull();
    const notif = await db.notification.findFirst({
      where: { userId: killer.id, relatedId: `agent-deadline-${TODAY}` },
    });
    expect(notif).toBeNull();
    const settings = await db.userSettings.findUniqueOrThrow({ where: { userId: killer.id } });
    expect(settings.agentActionsCount).toBe(0);
    // The aborted tick did not hold the slot hostage.
    expect(settings.agentTickLeaseAt).toBeNull();
  });
});
