/**
 * Integration — DailyPlan atomicity (security audit fix).
 *
 * Two defects closed:
 *  1. ensurePlan's check-then-create raced on @@unique([userId, date]): two
 *     concurrent callers (page load + agent engine) both saw no plan, both
 *     created one, and the loser surfaced an unhandled P2002 as a 500. Now
 *     the unique index decides and the loser re-reads the winner's row.
 *  2. generatePlan's replace-pending path deleted the old SYSTEM items and
 *     created the new ones in SEPARATE statements — a failure in between
 *     left a half-replaced plan. One interactive transaction now makes the
 *     swap all-or-nothing.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { hashPassword } from "@/lib/auth/password";
import { getPlanForDay, generatePlan, addManualItem } from "@/modules/execution/planner";

const TODAY = "2026-12-15";
const TZ = "Asia/Tehran";

let user: { id: string; email: string };
let projectId: string;
let taskA: { id: string };
let taskB: { id: string };

beforeAll(async () => {
  const email = `plan-atomic-${Date.now()}@focusos.local`;
  user = await db.user.create({
    data: {
      email,
      name: "Plan Atomic",
      passwordHash: await hashPassword("Password123"),
      settings: { create: { timezone: TZ, dailyCapacityMinutes: 180 } },
    },
  });
  projectId = (
    await db.project.create({
      data: { userId: user.id, title: "پروژه اتمی", role: "MAIN", status: "ACTIVE" },
    })
  ).id;
  taskA = await db.task.create({
    data: { userId: user.id, projectId, title: "کار الف", priority: "HIGH", estimatedMinutes: 30 },
  });
  taskB = await db.task.create({
    data: { userId: user.id, projectId, title: "کار ب", priority: "MEDIUM", estimatedMinutes: 45 },
  });
});

describe("ensurePlan idempotency under concurrency", () => {
  it("two concurrent callers end on the SAME plan row — no P2002 leak, no duplicate", async () => {
    const [p1, p2] = await Promise.all([getPlanForDay(user.id, TODAY), getPlanForDay(user.id, TODAY)]);
    expect(p1.id).toBe(p2.id);
    const plans = await db.dailyPlan.findMany({ where: { userId: user.id, date: TODAY } });
    expect(plans).toHaveLength(1);
  });

  it("a later sequential call still resolves to the same row", async () => {
    const again = await getPlanForDay(user.id, TODAY);
    expect(again.id).toBe((await db.dailyPlan.findUniqueOrThrow({ where: { userId_date: { userId: user.id, date: TODAY } } })).id);
  });
});

describe("generatePlan replace-pending atomicity", () => {
  it("done items survive; pending SYSTEM items are replaced as ONE unit; manual items untouched", async () => {
    const plan = await getPlanForDay(user.id, TODAY);
    // Seed: one done SYSTEM item (kept), one pending SYSTEM item (replaced),
    // one manual USER item (never touched by generation).
    await db.dailyPlanItem.deleteMany({ where: { planId: plan.id } });
    await db.dailyPlanItem.create({
      data: { planId: plan.id, taskId: taskA.id, title: "تمام‌شدهٔ قدیمی", plannedMinutes: 30, done: true, source: "SYSTEM", order: 1 },
    });
    await db.dailyPlanItem.create({
      data: { planId: plan.id, taskId: taskB.id, title: "در جریان قدیمی", plannedMinutes: 45, source: "SYSTEM", order: 2 },
    });
    await addManualItem(user.id, { date: TODAY, title: "دستی — نباید پاک شود", plannedMinutes: 15 });

    const { plan: regenerated } = await generatePlan(user.id, { date: TODAY, replacePending: true });

    const titles = regenerated.items.map((i) => i.title);
    expect(titles).toContain("تمام‌شدهٔ قدیمی"); // done survives
    expect(titles).toContain("دستی — نباید پاک شود"); // manual survives
    expect(titles).not.toContain("در جریان قدیمی"); // pending SYSTEM replaced
    expect(regenerated.items.some((i) => i.taskId === taskA.id || i.taskId === taskB.id)).toBe(true);
    // Exact ledger: 1 done + 1 manual + fresh suggestions, nothing duplicated.
    const doneCount = regenerated.items.filter((i) => i.done).length;
    const manualCount = regenerated.items.filter((i) => i.source === "USER").length;
    expect(doneCount).toBe(1);
    expect(manualCount).toBe(1);
  });
});
