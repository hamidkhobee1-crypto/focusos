/**
 * Integration — Failure Intelligence feeds the REAL planner (wave 0.27.1).
 *
 * Through generatePlan against the real database: a user whose past 14-day
 * ledger shows a 100% miss rate and a chronically avoided task gets a plan
 * where the chronic task comes back as a 15-minute slice carrying its real
 * history, every item explains the reduced effective capacity, and the plan
 * row's DECLARED capacity is never rewritten. A clean user (no failure
 * ledger) gets the exact classic behavior — full estimates, no haircut
 * reasons. The engine can only become more honest, never different for its
 * own sake.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { hashPassword } from "@/lib/auth/password";
import { dayStringInTz, addDays } from "@/lib/time";
import { generatePlan } from "@/modules/execution/planner";

const TZ = "Asia/Tehran";
const stamp = Date.now();

let failing: { id: string; email: string };
let clean: { id: string; email: string };
let projectIdF: string;
let projectIdC: string;
let chronicTask: { id: string };
let today = "";

beforeAll(async () => {
  today = dayStringInTz(new Date(), TZ);
  failing = await db.user.create({
    data: {
      email: `fi-planner-${stamp}@focusos.local`,
      name: "Failing User",
      passwordHash: await hashPassword("Password123"),
      settings: { create: { timezone: TZ, dailyCapacityMinutes: 180 } },
    },
  });
  clean = await db.user.create({
    data: {
      email: `fi-clean-${stamp}@focusos.local`,
      name: "Clean User",
      passwordHash: await hashPassword("Password123"),
      settings: { create: { timezone: TZ, dailyCapacityMinutes: 180 } },
    },
  });
  projectIdF = (
    await db.project.create({
      data: { userId: failing.id, title: "پروژهٔ کاربر شکست‌خورده", role: "MAIN", status: "ACTIVE" },
    })
  ).id;
  projectIdC = (
    await db.project.create({
      data: { userId: clean.id, title: "پروژهٔ کاربر سالم", role: "MAIN", status: "ACTIVE" },
    })
  ).id;

  chronicTask = await db.task.create({
    data: { userId: failing.id, projectId: projectIdF, title: "کار مزمن واقعی", priority: "MEDIUM", estimatedMinutes: 60 },
  });
  // The clean user's own medium task (same estimate) for the classic-behavior mirror.
  await db.task.create({
    data: { userId: clean.id, projectId: projectIdC, title: "کار سالم", priority: "MEDIUM", estimatedMinutes: 60 },
  });

  // The failing user's past ledger: 4 past days × 3 SYSTEM items, ALL missed
  // — 12 planned, 12 missed → missRate 1.0 (≥0.5 → 0.7 scale) and the
  // chronic task missed on all 4 days (doneCount 0 → chronic).
  for (let i = 1; i <= 4; i += 1) {
    await db.dailyPlan.create({
      data: {
        userId: failing.id,
        date: addDays(today, -i),
        capacityMinutes: 180,
        items: {
          create: [
            { taskId: chronicTask.id, title: "کار مزمن واقعی", plannedMinutes: 60, order: 0, done: false, source: "SYSTEM" },
            { title: `همراه روز ${i}`, plannedMinutes: 30, order: 1, done: false, source: "SYSTEM" },
            { title: `ادامهٔ روز ${i}`, plannedMinutes: 30, order: 2, done: false, source: "SYSTEM" },
          ],
        },
      },
    });
  }
});

describe("generatePlan — failure-aware behavior for the failing ledger", () => {
  it("the chronic task returns as a 15-minute slice carrying its real history", async () => {
    const { plan } = await generatePlan(failing.id, { replacePending: true });
    const item = plan.items.find((it) => it.taskId === chronicTask.id);
    expect(item).toBeTruthy();
    expect(item!.plannedMinutes).toBe(15);
    const reasons: string[] = JSON.parse(item!.reasonsJson);
    expect(reasons.join(" ")).toContain("قطعهٔ کوچک");
    expect(reasons.join(" ")).toContain("برنامه‌ریزی شد و انجام نشد");
  });

  it("every generated item explains the reduced effective capacity", async () => {
    const { plan } = await generatePlan(failing.id, { replacePending: true });
    expect(plan.items.length).toBeGreaterThan(0);
    for (const item of plan.items) {
      const reasons: string[] = JSON.parse(item.reasonsJson);
      expect(reasons.join(" ")).toContain("نرخ عدم انجام");
      expect(reasons.join(" ")).toContain("ظرفیت مؤثر");
    }
  });

  it("the plan row's DECLARED capacity is never rewritten (180 stays 180)", async () => {
    const { plan } = await generatePlan(failing.id, { replacePending: true });
    expect(plan.capacityMinutes).toBe(180);
  });
});

describe("generatePlan — the clean user keeps the classic behavior", () => {
  it("full estimates and zero failure reasons in the reasons ledger", async () => {
    const { plan } = await generatePlan(clean.id, { replacePending: true });
    const item = plan.items.find((it) => it.title === "کار سالم");
    expect(item).toBeTruthy();
    expect(item!.plannedMinutes).toBe(60);
    const reasons: string[] = JSON.parse(item!.reasonsJson);
    expect(reasons.join(" ")).not.toContain("قطعهٔ کوچک");
    expect(reasons.join(" ")).not.toContain("نرخ عدم انجام");
  });
});
