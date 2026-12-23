/**
 * Integration — planner idempotency under the (planId, taskId) unique index
 * (reconciliation wave 0.27.1-E, mirroring the parallel hardening line's
 * contract onto the canonical stacked line). Pinned:
 *   1. the unique index rejects a duplicate (planId, taskId) at the DB level;
 *      manual items (taskId NULL) stay unconstrained — multiple NULLs allowed;
 *   2. generatePlan with replacePending=false absorbs the duplicate honestly
 *      (P2002 → skip) and never doubles a task across runs;
 *   3. addManualItem of an ALREADY-planned task answers 409 ALREADY_PLANNED;
 *   4. moveItemToTomorrow deduplicates a repeated move — the target day's
 *      pending row is UPDATED with the newest reason, never stacked.
 */
import { beforeAll, afterAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { hashPassword } from "@/lib/auth/password";
import { addManualItem, generatePlan, moveItemToTomorrow } from "@/modules/execution/planner";
import { ApiError } from "@/lib/api/api-error";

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

afterAll(async () => {
  await db.user.delete({ where: { id: user.id } }).catch(() => undefined);
});

describe("planner idempotency (reconciliation wave 0.27.1-E)", () => {
  it("the (planId, taskId) unique index rejects a duplicate insert at the DB level; NULL taskIds stay free", async () => {
    const plan = await db.dailyPlan.upsert({
      where: { userId_date: { userId: user.id, date: "2026-12-25" } },
      create: { userId: user.id, date: "2026-12-25" },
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
    const first = await generatePlan(user.id, { date: "2026-12-26", replacePending: false });
    expect(first.suggestions.length).toBeGreaterThan(0);
    const second = await generatePlan(user.id, { date: "2026-12-26", replacePending: false });
    const taskIds = (
      await db.dailyPlanItem.findMany({
        where: { plan: { userId: user.id, date: "2026-12-26" }, taskId: { not: null } },
      })
    ).map((r) => r.taskId);
    expect(new Set(taskIds).size).toBe(taskIds.length); // no duplicates
    expect(second.plan.items.length).toBeGreaterThan(0);
  });

  it("addManualItem of an already-planned task answers 409 ALREADY_PLANNED", async () => {
    const task = await db.task.findFirstOrThrow({
      where: { userId: user.id, title: "وظیفهٔ یک" },
    });
    await expect(
      addManualItem(user.id, { date: "2026-12-26", title: "افزودن تکراری", plannedMinutes: 30, taskId: task.id })
    ).rejects.toMatchObject({ status: 409, code: "ALREADY_PLANNED" });
    // And the plan still holds exactly ONE row for that task:
    const rows = await db.dailyPlanItem.findMany({
      where: { plan: { userId: user.id, date: "2026-12-26" }, taskId: task.id },
    });
    expect(rows).toHaveLength(1);
  });

  it("moveItemToTomorrow deduplicates a repeated move — newest reason wins, nothing stacks", async () => {
    const generated = await generatePlan(user.id, { date: "2026-12-27", replacePending: true });
    const item = generated.plan.items.find((i) => i.taskId)!;
    const moved1 = await moveItemToTomorrow(user.id, item.id, "علت اول");
    expect(moved1.movedReason).toBe("علت اول");
    // Regenerate the source day, then move the FRESH copy of the same task:
    // the target day already holds the pending row from the first move, so
    // the dedupe path must UPDATE it instead of stacking a second copy.
    await generatePlan(user.id, { date: "2026-12-27", replacePending: true });
    const freshCopy = (
      await db.dailyPlanItem.findMany({
        where: { plan: { userId: user.id, date: "2026-12-27" }, taskId: item.taskId },
      })
    )[0]!;
    const moved2 = await moveItemToTomorrow(user.id, freshCopy.id, "علت دوم — عجله");
    expect(moved2.movedReason).toBe("علت دوم — عجله");
    // The target day (12-28) holds exactly ONE pending row for the task,
    // carrying the NEWEST reason:
    const target = await db.dailyPlanItem.findMany({
      where: { plan: { userId: user.id, date: "2026-12-28" }, taskId: item.taskId },
    });
    expect(target).toHaveLength(1);
    expect(target[0]?.movedReason).toBe("علت دوم — عجله");
    // The audit says the second move was a dedupe, not a create (meta is a
    // JSON string on SQLite — parsed here, not filtered server-side):
    const audits = await db.auditLog.findMany({
      where: { userId: user.id, action: "planner.item_moved" },
      orderBy: { createdAt: "desc" },
      take: 5,
    });
    const metas = audits.map((a) => {
      try {
        return JSON.parse(a.meta ?? "{}") as { deduplicated?: boolean; to?: string };
      } catch {
        return {};
      }
    });
    expect(metas.some((m) => m.deduplicated === true)).toBe(true);
  });
});
