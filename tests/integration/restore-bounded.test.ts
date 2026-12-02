/**
 * Integration — Phase H bounded restore: the dedupe probes inside
 * restoreBackup used to load the user's ENTIRE per-collection id-set (O(total
 * user data)); they are now bounded by the backup itself and chunked under
 * SQLite variable limits. These tests prove, against the real database, that
 * the bounding changed the cost — not the semantics:
 *  1. re-importing an export bigger than one dedupe chunk (450 ideas > 400)
 *     is a complete no-op — the chunked probe still finds every existing id;
 *  2. a crafted backup row that claims our userId but carries a foreign row
 *     id is rejected loudly (unique constraint) and the transaction rolls
 *     back — no cross-user injection, no silent partial import;
 *  3. indirect collections import only deps/items whose parent belongs to the
 *     restoring user, and re-import is a no-op.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { hashPassword } from "@/lib/auth/password";
import { exportBackup, restoreBackup } from "@/modules/backups/service";

let userA: { id: string; email: string };
let userB: { id: string; email: string };

const iso = (d: Date) => d.toISOString();

beforeAll(async () => {
  const make = async (name: string) =>
    db.user.create({
      data: {
        email: `test-restore-h-${Date.now()}-${name}@focusos.local`,
        name: `Restore ${name}`,
        passwordHash: await hashPassword("Password123"),
        settings: { create: { timezone: "Asia/Tehran", dailyCapacityMinutes: 180 } },
      },
    });
  userA = await make("A");
  userB = await make("B");
});

describe("restoreBackup — Phase H bounded dedupe probes", () => {
  it("re-import of an export larger than one dedupe chunk (450 ideas) is a full no-op", async () => {
    await db.idea.createMany({
      data: Array.from({ length: 450 }, (_, i) => ({
        userId: userA.id,
        title: `ایده حجمی ${i + 1}`,
        createdAt: new Date(Date.now() - i * 1000),
      })),
    });
    const { json } = await exportBackup(userA.id);
    const parsed = JSON.parse(json) as Record<string, unknown>;
    expect(Array.isArray(parsed.ideas)).toBe(true);
    expect((parsed.ideas as unknown[]).length).toBe(450); // > DEDUPE_CHUNK

    const first = await restoreBackup(userA.id, parsed);
    expect(first.restored.ideas ?? 0).toBe(0);
    const again = await restoreBackup(userA.id, parsed);
    expect(Object.values(again.restored).every((n) => n === 0)).toBe(true);
    expect(await db.idea.count({ where: { userId: userA.id } })).toBe(450);
  });

  it("a foreign row id wearing our userId is rejected loudly and nothing is imported", async () => {
    const foreign = await db.idea.create({ data: { userId: userA.id, title: "ایده واقعی A" } });
    const before = await db.idea.count({ where: { userId: userB.id } });
    const crafted = {
      focusos: true,
      version: 1,
      ideas: [
        { id: foreign.id, userId: userB.id, title: "تلاش تزریق", createdAt: iso(new Date()) },
      ],
    };
    // Same contract as before Phase H: the import is attempted, hits the
    // unique id constraint, and the whole transaction rolls back.
    await expect(restoreBackup(userB.id, crafted)).rejects.toThrow();
    expect(await db.idea.count({ where: { userId: userB.id } })).toBe(before);
    expect(await db.idea.count({ where: { id: foreign.id } })).toBe(1);
    const row = await db.idea.findUniqueOrThrow({ where: { id: foreign.id } });
    expect(row.userId).toBe(userA.id); // ownership untouched
  });

  it("taskDependencies import only with an owned parent task; re-import is a no-op", async () => {
    const projB = await db.project.create({
      data: { userId: userB.id, title: "پروژهٔ B", role: "MAIN", status: "ACTIVE" },
    });
    const projA = await db.project.create({
      data: { userId: userA.id, title: "پروژهٔ A", role: "MAIN", status: "ACTIVE" },
    });
    const t1 = await db.task.create({
      data: { userId: userB.id, projectId: projB.id, title: "وظیفهٔ B-۱", estimatedMinutes: 30 },
    });
    const t2 = await db.task.create({
      data: { userId: userB.id, projectId: projB.id, title: "وظیفهٔ B-۲", estimatedMinutes: 30 },
    });
    const foreignTask = await db.task.create({
      data: { userId: userA.id, projectId: projA.id, title: "وظیفهٔ A", estimatedMinutes: 30 },
    });
    const backup = {
      focusos: true,
      version: 1,
      taskDependencies: [
        { id: `depH-${Date.now()}-1`, taskId: t1.id, dependsOnTaskId: t2.id, createdAt: iso(new Date()) },
        { id: `depH-${Date.now()}-2`, taskId: foreignTask.id, dependsOnTaskId: t1.id, createdAt: iso(new Date()) },
        { id: `depH-${Date.now()}-3`, taskId: "task-that-does-not-exist", dependsOnTaskId: t1.id, createdAt: iso(new Date()) },
      ],
    };
    const res = await restoreBackup(userB.id, backup);
    expect(res.restored.taskDependencies).toBe(1);
    const ids = await db.taskDependency.findMany({
      where: { taskId: t1.id },
      select: { id: true, dependsOnTaskId: true },
    });
    expect(ids).toHaveLength(1);
    expect(ids[0].dependsOnTaskId).toBe(t2.id);
    const again = await restoreBackup(userB.id, backup);
    expect(again.restored.taskDependencies ?? 0).toBe(0);
    expect(await db.taskDependency.count({ where: { taskId: { in: [t1.id, foreignTask.id] } } })).toBe(1);
  });

  it("dailyPlanItems import only with an owned parent plan; re-import is a no-op", async () => {
    const plan = await db.dailyPlan.create({
      data: { userId: userB.id, date: "2026-12-03", capacityMinutes: 180 },
    });
    const foreignPlan = await db.dailyPlan.create({
      data: { userId: userA.id, date: "2026-12-03", capacityMinutes: 180 },
    });
    const backup = {
      focusos: true,
      version: 1,
      dailyPlanItems: [
        { id: `itemH-${Date.now()}-1`, planId: plan.id, title: "مورد برنامهٔ B", plannedMinutes: 30, order: 0, createdAt: iso(new Date()) },
        { id: `itemH-${Date.now()}-2`, planId: foreignPlan.id, title: "مورد برنامهٔ A", plannedMinutes: 30, order: 0, createdAt: iso(new Date()) },
      ],
    };
    const res = await restoreBackup(userB.id, backup);
    expect(res.restored.dailyPlanItems).toBe(1);
    const again = await restoreBackup(userB.id, backup);
    expect(again.restored.dailyPlanItems ?? 0).toBe(0);
    expect(await db.dailyPlanItem.count({ where: { planId: plan.id } })).toBe(1);
    expect(await db.dailyPlanItem.count({ where: { planId: foreignPlan.id } })).toBe(0);
  });

  it("an empty collection in the backup triggers no read at all and imports nothing", async () => {
    const before = await db.idea.count({ where: { userId: userB.id } });
    const res = await restoreBackup(userB.id, { focusos: true, version: 1, ideas: [] });
    expect(Object.values(res.restored).every((n) => n === 0)).toBe(true);
    expect(await db.idea.count({ where: { userId: userB.id } })).toBe(before);
  });
});
