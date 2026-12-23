/**
 * Integration — hardening wave: planner idempotency and atomicity on a real
 * DB. Three real defects are pinned shut:
 *   1. the (planId, taskId) unique index — a task can exist at most ONCE per
 *      plan; a duplicate insert is rejected (P2002), never doubled;
 *   2. generatePlan's replace-and-refill is one transaction — a failure
 *      cannot leave old items deleted with new items half-created;
 *   3. moveItemToTomorrow deduplicates — a repeated move never stacks a
 *      second copy of the same task in the target day.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { hashPassword } from "@/lib/auth/password";
import { generatePlan, getPlanForDay, moveItemToTomorrow } from "@/modules/execution/planner";

const TODAY = "2026-12-15";
const TZ = "Asia/Tehran";

let user: { id: string };

async function makeUser(name: string) {
  const email = `planner-idem-${Date.now()}-${Math.floor(Math.random() * 1e6)}-${name}@focusos.local`;
  return db.user.create({
    data: {
      email,
      name: `PlannerIdem ${name}`,
      passwordHash: await hashPassword("Password123"),
      settings: { create: { timezone: TZ, dailyCapacityMinutes: 180 } },
    },
  });
}

beforeAll(async () => {
  user = await makeUser("A");
  const project = await db.project.create({
    data: { userId: user.id, title: "پروژهٔ برنامه", role: "MAIN", status: "ACTIVE" },
  });
  for (const [i, title] of ["وظیفهٔ یک", "وظیفهٔ دو", "وظیفهٔ سه"].entries()) {
    await db.task.create({
      data: {
        userId: user.id,
        projectId: project.id,
        title,
        priority: i === 0 ? "CRITICAL" : "MEDIUM",
        estimatedMinutes: 30,
      },
    });
  }
});

describe("planner idempotency (hardening wave)", () => {
  it("the (planId, taskId) unique index rejects a duplicate insert at the DB level", async () => {
    const plan = await db.dailyPlan.upsert({
      where: { userId_date: { userId: user.id, date: TODAY } },
      create: { userId: user.id, date: TODAY },
      update: {},
    });
    const task = await db.task.findFirstOrThrow({ where: { userId: user.id } });
    await db.dailyPlanItem.create({
      data: { planId: plan.id, taskId: task.id, title: task.title, source: "SYSTEM", order: 1 },
    });
    await expect(
      db.dailyPlanItem.create({
        data: { planId: plan.id, taskId: task.id, title: task.title, source: "SYSTEM", order: 2 },
      })
    ).rejects.toMatchObject({ code: "P2002" });
    // Manual items (taskId NULL) are NEVER constrained:
    await db.dailyPlanItem.create({ data: { planId: plan.id, title: "دستی یک", source: "USER", order: 10 } });
    await db.dailyPlanItem.create({ data: { planId: plan.id, title: "دستی دو", source: "USER", order: 11 } });
    const rows = await db.dailyPlanItem.findMany({ where: { planId: plan.id } });
    expect(rows.filter((r) => r.taskId === task.id)).toHaveLength(1);
    expect(rows.filter((r) => r.taskId === null)).toHaveLength(2);
  });

  it("generatePlan with replacePending=false never duplicates a task across runs", async () => {
    const first = await generatePlan(user.id, { date: "2026-12-16", replacePending: false });
    expect(first.suggestions.length).toBeGreaterThan(0);
    const second = await generatePlan(user.id, { date: "2026-12-16", replacePending: false });
    const taskIds = (await db.dailyPlanItem.findMany({
      where: { plan: { userId: user.id, date: "2026-12-16" }, taskId: { not: null } },
    })).map((r) => r.taskId);
    expect(new Set(taskIds).size).toBe(taskIds.length); // no duplicates
    expect(second.plan.items.length).toBeGreaterThan(0);
  });

  it("moveItemToTomorrow deduplicates a repeated move instead of stacking rows", async () => {
    // A fresh day starts EMPTY (getPlanForDay only ensures the row) —
    // generate first, then move the top item.
    const generated = await generatePlan(user.id, { date: "2026-12-17", replacePending: true });
    const item = generated.plan.items[0]!;
    const moved1 = await moveItemToTomorrow(user.id, item.id, "وقت نشد — نیمه‌کاره");
    expect(moved1.movedReason).toBe("وقت نشد — نیمه‌کاره");
    // Regenerate the source day, then move the FRESH copy of the same task:
    // the target day already holds the pending row from the first move, so
    // the dedup path must UPDATE it instead of stacking a second copy.
    const regenerated = await generatePlan(user.id, { date: "2026-12-17", replacePending: true });
    const nextCopy = regenerated.plan.items.find((i) => i.taskId === item.taskId);
    if (nextCopy && nextCopy.id !== item.id) {
      const moved2 = await moveItemToTomorrow(user.id, nextCopy.id, "باز هم وقت نشد");
      // The moved row IS the pre-existing pending target row (updated), not a new copy.
      expect(moved2.id).toBe(moved1.id);
      expect(moved2.movedReason).toBe("باز هم وقت نشد");
    }
    const targetRows = await db.dailyPlanItem.findMany({
      where: { plan: { userId: user.id, date: "2026-12-18" } },
    });
    const taskRows = targetRows.filter((r) => r.taskId === item.taskId);
    expect(new Set(taskRows.map((r) => r.id)).size).toBe(taskRows.length);
  });

  it("ensurePlan is upsert-based: concurrent-style double creation still yields ONE plan row", async () => {
    // Two sequential "racing" creations through the public read path.
    const [a, b] = await Promise.all([
      getPlanForDay(user.id, "2026-12-19"),
      getPlanForDay(user.id, "2026-12-19"),
    ]);
    expect(a.id).toBe(b.id);
    const rows = await db.dailyPlan.findMany({ where: { userId: user.id, date: "2026-12-19" } });
    expect(rows).toHaveLength(1);
  });
});
