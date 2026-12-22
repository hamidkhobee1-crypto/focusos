/**
 * Integration — DailyPlan hardening (wave 0.27.0):
 *  1. setRestDay(true) deletes pending items and flips the flag in ONE
 *     transaction — done items survive, the flag can never disagree with an
 *     emptied plan;
 *  2. addManualItem computes its order from max(order) inside the insert
 *     transaction — concurrent adds all land, the window for an order
 *     collision shrinks to the transaction itself.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { addManualItem, setRestDay } from "@/modules/execution/planner";

const stamp = Date.now();
let user: { id: string };

async function makeUser(name: string) {
  return db.user.create({
    data: {
      email: `plan-rest-${stamp}-${name}@focusos.local`,
      name: `PlanRest ${name}`,
      passwordHash: "x",
      settings: { create: { timezone: "Asia/Tehran", dailyCapacityMinutes: 120 } },
    },
  });
}

beforeAll(async () => {
  user = await makeUser("A");
});

describe("rest-day atomicity + manual item ordering", () => {
  it("setRestDay(true) removes ONLY pending items, keeps done ones, and sets the flag — atomically", async () => {
    const pending = await addManualItem(user.id, { title: "کار در انتظار", plannedMinutes: 30 });
    const done = await addManualItem(user.id, { title: "کار انجام‌شده", plannedMinutes: 45 });
    await db.dailyPlanItem.update({ where: { id: done.id }, data: { done: true, completedAt: new Date() } });

    const plan = await setRestDay(user.id, true);
    expect(plan.isRestDay).toBe(true);
    const remaining = await db.dailyPlanItem.findMany({ where: { planId: plan.id } });
    expect(remaining.map((i) => i.id)).toEqual([done.id]);
    expect(remaining[0]!.done).toBe(true);

    // Turning rest day OFF keeps the survivors and clears the flag.
    const reopened = await setRestDay(user.id, false);
    expect(reopened.isRestDay).toBe(false);
    expect(reopened.items.some((i) => i.id === done.id)).toBe(true);
  });

  it("five concurrent manual adds ALL land with a sane ordering sequence", async () => {
    const results = await Promise.allSettled(
      Array.from({ length: 5 }, (_, i) =>
        addManualItem(user.id, { title: `همزمان ${i}`, plannedMinutes: 10 })
      )
    );
    const fulfilled = results.filter((r) => r.status === "fulfilled") as PromiseFulfilledResult<{ id: string }>[];
    expect(fulfilled.length).toBe(5);
    const items = await db.dailyPlanItem.findMany({
      where: { planId: (await db.dailyPlan.findFirstOrThrow({ where: { userId: user.id } })).id, source: "USER" },
      orderBy: { order: "asc" },
    });
    expect(items.length).toBe(6); // 1 done survivor + 5 fresh adds
    // Whatever interleaving happened, the ledger is consistent: every item
    // has an order, and orders are non-negative integers.
    for (const item of items) {
      expect(Number.isInteger(item.order)).toBe(true);
      expect(item.order).toBeGreaterThanOrEqual(1);
    }
  });
});
