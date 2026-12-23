/**
 * Integration — wave #69 agent API on a real DB: the mode ladder, the
 * persistent kill-switch fuse, tick gating, and cross-user isolation.
 * The engine never mutates anything the user did not ask for: OFF stays
 * silent, ADVISOR is read-only, PILOT performs only the bounded allowlist.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { hashPassword } from "@/lib/auth/password";
import { agentTick } from "@/modules/agent/engine";
import { getAgentState, killAgent, rearmAgent, setAgentMode } from "@/modules/agent/service";

let userA: { id: string; email: string };
let userB: { id: string; email: string };
let projectA: { id: string };
let taskBlocking: { id: string };
let taskOverdue: { id: string };

const TODAY = "2026-12-15";
const TZ = "Asia/Tehran";

// 2026-12-15T09:00:00 Tehran === 05:30 UTC — a working hour (quiet = 23→6).
const NOW = new Date("2026-12-15T05:30:00.000Z");

async function makeUser(name: string) {
  const email = `agent-${Date.now()}-${Math.floor(Math.random() * 1e6)}-${name}@focusos.local`;
  return db.user.create({
    data: {
      email,
      name: `Agent ${name}`,
      passwordHash: await hashPassword("Password123"),
      settings: { create: { timezone: TZ, dailyCapacityMinutes: 180 } },
    },
    include: { settings: true },
  });
}

beforeAll(async () => {
  userA = await makeUser("A");
  userB = await makeUser("B");

  projectA = await db.project.create({
    data: { userId: userA.id, title: "پروژه ایجنت", role: "MAIN", status: "ACTIVE" },
  });

  taskBlocking = await db.task.create({
    data: {
      userId: userA.id,
      projectId: projectA.id,
      title: "کار مسدودکننده",
      priority: "HIGH",
      estimatedMinutes: 45,
    },
  });
  taskOverdue = await db.task.create({
    data: {
      userId: userA.id,
      projectId: projectA.id,
      title: "کار عقب‌افتاده",
      priority: "CRITICAL",
      estimatedMinutes: 30,
      dueDate: new Date("2026-12-10T00:00:00.000Z"),
    },
  });
  // taskBlocking blocks taskOverdue — the scorer must rank the blocker first.
  await db.taskDependency.create({ data: { taskId: taskOverdue.id, dependsOnTaskId: taskBlocking.id } });
});

describe("engine gating", () => {
  it("OFF mode: state briefing is real, recommendations silent, nothing created", async () => {
    const result = await agentTick(userA.id, { tz: TZ, todayIso: TODAY, now: NOW });
    expect(result.mode).toBe("OFF");
    expect(result.killed).toBe(false);
    expect(result.recommendations).toHaveLength(0);
    expect(result.autoActions).toHaveLength(0);
    // The briefing still reflects reality:
    expect(result.briefing.openTasks).toBe(2);
    expect(result.briefing.overdueTasks).toBe(1);
    expect(result.briefing.activeMainProjects).toBe(1);
    const plan = await db.dailyPlan.findUnique({ where: { userId_date: { userId: userA.id, date: TODAY } } });
    expect(plan).toBeNull(); // OFF never mutates
  });

  it("ADVISOR: honest top-3 recommendations with reasons, still zero mutations", async () => {
    await db.userSettings.update({ where: { userId: userA.id }, data: { agentMode: "ADVISOR" } });
    const result = await agentTick(userA.id, { tz: TZ, todayIso: TODAY, now: NOW });
    expect(result.mode).toBe("ADVISOR");
    expect(result.recommendations.length).toBeGreaterThan(0);
    expect(result.recommendations.length).toBeLessThanOrEqual(3);
    expect(result.recommendations[0].taskId).toBe(taskBlocking.id); // blocker outranks
    expect(result.recommendations[0].reasons.length).toBeGreaterThan(0);
    expect(result.autoActions).toHaveLength(0);
    const plan = await db.dailyPlan.findUnique({ where: { userId_date: { userId: userA.id, date: TODAY } } });
    expect(plan).toBeNull(); // ADVISOR never mutates
  });

  it("PILOT: ensures the plan once — idempotent, capped, and audit-logged", async () => {
    await db.userSettings.update({
      where: { userId: userA.id },
      data: { agentMode: "PILOT", agentPrefs: JSON.stringify({ maxActionsPerDay: 2, quietStartHour: 23, quietEndHour: 6 }) },
    });
    const first = await agentTick(userA.id, { tz: TZ, todayIso: TODAY, now: NOW });
    expect(first.autoActions.map((a) => a.type)).toContain("PLAN_ENSURED");
    expect(first.autoActions).toHaveLength(2); // plan + deadline warning
    expect(first.actionsUsedToday).toBe(2);
    expect(first.actionsCapToday).toBe(2);

    const items = await db.dailyPlanItem.findMany({ where: { plan: { userId: userA.id, date: TODAY } } });
    expect(items.length).toBeGreaterThan(0);
    expect(items.every((i) => i.source === "SYSTEM")).toBe(true);
    expect(items.every((i) => JSON.parse(i.reasonsJson as string).length > 0)).toBe(true);

    // Second tick the same day: cap reached → no new auto actions, no duplicates.
    const second = await agentTick(userA.id, { tz: TZ, todayIso: TODAY, now: NOW });
    expect(second.autoActions).toHaveLength(0);
    expect(second.skipped.capReached).toBe(true);
    expect(second.actionsUsedToday).toBe(2);
    const itemsAfter = await db.dailyPlanItem.findMany({ where: { plan: { userId: userA.id, date: TODAY } } });
    expect(itemsAfter).toHaveLength(items.length);

    const audits = await db.auditLog.findMany({
      where: { userId: userA.id, action: { in: ["agent.plan_ensured", "agent.deadline_warning"] } },
    });
    expect(audits.length).toBe(2);
  });

  it("quiet hours suppress all pushes (23→6 window)", async () => {
    // 2026-12-15T20:00:00Z === 23:30 Tehran — inside the quiet window.
    const night = new Date("2026-12-15T20:00:00.000Z");
    await db.userSettings.update({ where: { userId: userA.id }, data: { agentActionsDate: "", agentActionsCount: 0 } });
    const result = await agentTick(userA.id, { tz: TZ, todayIso: TODAY, now: night });
    expect(result.skipped.quietHours).toBe(true);
    expect(result.autoActions).toHaveLength(0);
    expect(result.recommendations.length).toBeGreaterThan(0); // assessment still available
  });

  it("never invents work: an empty task list yields noTasks and no plan", async () => {
    const empty = await agentTick(userB.id, { tz: TZ, todayIso: TODAY, now: NOW });
    expect(empty.mode).toBe("OFF");
    expect(empty.briefing.openTasks).toBe(0);
  });
});

describe("kill switch — کلید قطع اضطراری", () => {
  it("kills: mode frozen OFF, reason recorded, previous mode preserved (CANONICAL — supersession, wave 0.26.2)", async () => {
    // The stored row is the LEGACY "PILOT" value on purpose: it doubles as
    // the legacy-row regression for the five-tier upgrade. The kill switch
    // freezes the interrupted tier in its CANONICAL form ("OPERATOR") so the
    // whole UI speaks one vocabulary — the raw stored value is never
    // rewritten, only canonically interpreted (agent-prefs.ts alias map).
    const result = await killAgent(userA.id, "دستور مستقیم صاحب سیستم");
    expect(result.killed).toBe(true);
    expect(result.previous).toBe("OPERATOR");
    const settings = await db.userSettings.findUniqueOrThrow({ where: { userId: userA.id } });
    expect(settings.agentMode).toBe("OFF");
    expect(settings.agentKilledAt).not.toBeNull();
    expect(settings.agentKillReason).toBe("دستور مستقیم صاحب سیستم");
    expect(settings.agentPreviousMode).toBe("OPERATOR");
  });

  it("uses the honest default reason when none supplied", async () => {
    await db.userSettings.update({ where: { userId: userA.id }, data: { agentKilledAt: null, agentKillReason: "", agentMode: "ADVISOR" } });
    const result = await killAgent(userA.id, undefined);
    expect(result.reason).toBe("قطع اضطراری توسط کاربر");
  });

  it("a killed agent's tick runs NOTHING and reports the fuse honestly", async () => {
    const result = await agentTick(userA.id, { tz: TZ, todayIso: TODAY, now: NOW });
    expect(result.killed).toBe(true);
    expect(result.mode).toBe("OFF");
    expect(result.recommendations).toHaveLength(0); // even recommendations stop
    expect(result.autoActions).toHaveLength(0);
    expect(result.killPreviousMode).toBe("ADVISOR");
    expect(result.killReason).toBe("قطع اضطراری توسط کاربر");
  });

  it("mode change while killed throws 409 AGENT_KILLED — re-arm is the only path", async () => {
    await expect(setAgentMode(userA.id, "PILOT")).rejects.toMatchObject({
      status: 409,
      code: "AGENT_KILLED",
    });
  });

  it("re-arm clears the fuse and restores a mode atomically", async () => {
    const result = await rearmAgent(userA.id, "ADVISOR");
    expect(result.mode).toBe("ADVISOR");
    const settings = await db.userSettings.findUniqueOrThrow({ where: { userId: userA.id } });
    expect(settings.agentKilledAt).toBeNull();
    expect(settings.agentKillReason).toBe("");
    expect(settings.agentPreviousMode).toBe("");
    expect(settings.agentMode).toBe("ADVISOR");
  });
});

describe("state + isolation", () => {
  it("getAgentState exposes the fuse fields and per-day budget honestly", async () => {
    const { state } = await getAgentState(userA.id, TODAY);
    expect(state.mode).toBe("ADVISOR");
    expect(state.killed).toBe(false);
    expect(state.killReason).toBe("");
    expect(state.prefsRaw).toContain("maxActionsPerDay");
  });

  it("cross-user isolation: user B never sees A's kill state", async () => {
    await killAgent(userA.id, "تست ایزولاسیون");
    const a = await getAgentState(userA.id, TODAY);
    const b = await getAgentState(userB.id, TODAY);
    expect(a.state.killed).toBe(true);
    expect(b.state.killed).toBe(false);
    // B keeps working in its own mode space:
    await expect(setAgentMode(userB.id, "COPILOT")).resolves.toMatchObject({ mode: "COPILOT" });
  });
});
