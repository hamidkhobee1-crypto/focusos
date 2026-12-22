/**
 * Integration — wave 0.26.2 «پنج سطح مجوز ایجنت» on a real DB.
 *
 * The five-tier ladder upgrades the old four-mode contract ADDITIVELY:
 *   OFF < OBSERVER < ADVISOR < COPILOT < OPERATOR < SUPERVISOR
 * and the stored legacy value "PILOT" reads canonically as OPERATOR through
 * the alias map (agent-prefs.ts) — an old row is never invalid, it is
 * canonically interpreted. These tests pin the three NEW behaviors:
 *   1. OBSERVER is byte-for-byte read-only (briefing travels, nothing else);
 *   2. the legacy "PILOT" row still runs its auto actions under its
 *      canonical name;
 *   3. SUPERVISOR adds exactly ONE consolidated per-day supervision report,
 *      built from real rows, deduped per day, counted against the same cap
 *      — while OPERATOR never receives one.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { hashPassword } from "@/lib/auth/password";
import { agentTick } from "@/modules/agent/engine";
import { rearmAgent, setAgentMode } from "@/modules/agent/service";
import { ACTIVE_AGENT_MODES } from "@/modules/agent/sweep";
import { AGENT_LEGACY_MODE_ALIASES } from "@/lib/agent-prefs";

let userC: { id: string; email: string }; // legacy PILOT row + SUPERVISOR/SUPERVISOR normalization
let userD: { id: string; email: string }; // SUPERVISOR tick with overdue task
let userE: { id: string; email: string }; // OPERATOR tick — never a supervision report

const TODAY = "2026-12-15";
const TZ = "Asia/Tehran";
// 2026-12-15T09:00:00 Tehran === 05:30 UTC — a working hour (quiet = 23→6).
const NOW = new Date("2026-12-15T05:30:00.000Z");

async function makeUser(name: string) {
  const email = `agent-tiers-${Date.now()}-${Math.floor(Math.random() * 1e6)}-${name}@focusos.local`;
  return db.user.create({
    data: {
      email,
      name: `Agent Tiers ${name}`,
      passwordHash: await hashPassword("Password123"),
      settings: { create: { timezone: TZ, dailyCapacityMinutes: 180 } },
    },
    include: { settings: true },
  });
}

async function makeTask(userId: string, projectId: string, title: string, overdue = false) {
  return db.task.create({
    data: {
      userId,
      projectId,
      title,
      priority: "HIGH",
      estimatedMinutes: 30,
      ...(overdue ? { dueDate: new Date("2026-12-10T00:00:00.000Z") } : {}),
    },
  });
}

beforeAll(async () => {
  userC = await makeUser("C");
  userD = await makeUser("D");
  userE = await makeUser("E");

  for (const u of [userC, userD, userE]) {
    const project = await db.project.create({
      data: { userId: u.id, title: "پروژه سطوح ایجنت", role: "MAIN", status: "ACTIVE" },
    });
    await makeTask(u.id, project.id, "وظیفهٔ واقعی سطوح");
    await makeTask(u.id, project.id, "وظیفهٔ عقب‌افتادهٔ سطوح", true);
  }
});

describe("OBSERVER — the strictest active tier", () => {
  it("reports the REAL briefing but stays byte-for-byte read-only", async () => {
    await db.userSettings.update({ where: { userId: userC.id }, data: { agentMode: "OBSERVER" } });
    const result = await agentTick(userC.id, { tz: TZ, todayIso: TODAY, now: NOW });

    // What it sees is real:
    expect(result.mode).toBe("OBSERVER");
    expect(result.killed).toBe(false);
    expect(result.briefing.openTasks).toBe(2);
    expect(result.briefing.overdueTasks).toBe(1);
    expect(result.briefing.activeMainProjects).toBe(1);

    // What it does is NOTHING:
    expect(result.recommendations).toHaveLength(0); // silent — that is ADVISOR's upgrade
    expect(result.autoActions).toHaveLength(0);
    const plan = await db.dailyPlan.findUnique({ where: { userId_date: { userId: userC.id, date: TODAY } } });
    expect(plan).toBeNull(); // no plan write
    const notifications = await db.notification.count({ where: { userId: userC.id } });
    expect(notifications).toBe(0); // no push
    const audits = await db.auditLog.count({ where: { userId: userC.id, action: { startsWith: "agent." } } });
    expect(audits).toBe(0); // not even an audit row
    const settings = await db.userSettings.findUniqueOrThrow({ where: { userId: userC.id } });
    expect(settings.agentLastTickAt).toBeNull(); // no telemetry write
    expect(settings.agentTickLeaseAt).toBeNull(); // nothing to serialize — no lease taken
    expect(settings.agentActionsCount).toBe(0); // the cap counter untouched
  });
});

describe("legacy PILOT row — canonically OPERATOR", () => {
  it("a stored PILOT row ticks as OPERATOR and still performs its auto actions", async () => {
    await db.userSettings.update({
      where: { userId: userC.id },
      data: { agentMode: "PILOT", agentActionsDate: "", agentActionsCount: 0 },
    });
    const result = await agentTick(userC.id, { tz: TZ, todayIso: TODAY, now: NOW });
    expect(result.mode).toBe("OPERATOR"); // canonical read — the alias at work
    expect(result.autoActions.map((a) => a.type)).toContain("PLAN_ENSURED");
    expect(result.autoActions.map((a) => a.type)).toContain("DEADLINE_WARNING");
    const items = await db.dailyPlanItem.findMany({ where: { plan: { userId: userC.id, date: TODAY } } });
    expect(items.length).toBeGreaterThan(0); // same behavior the old tier had
  });
});

describe("SUPERVISOR — one consolidated per-day report", () => {
  it("adds the supervision report on top of the OPERATOR actions, deduped per day, capped", async () => {
    // Real escalation source: the task's persistenceTotalAttempts is 1, so
    // the single attempt below makes /adaptive show it as «نیازمند تصمیم».
    const project = await db.project.findFirstOrThrow({ where: { userId: userD.id } });
    const task = await db.task.findFirstOrThrow({ where: { userId: userD.id, title: "وظیفهٔ واقعی سطوح" } });
    await db.userSettings.update({
      where: { userId: userD.id },
      data: { agentMode: "SUPERVISOR", persistenceTotalAttempts: 1, agentActionsDate: "", agentActionsCount: 0, agentPrefs: JSON.stringify({ maxActionsPerDay: 3, quietStartHour: 23, quietEndHour: 6 }) },
    });
    await db.strategyAttempt.create({
      data: {
        userId: userD.id,
        taskId: task.id,
        projectId: project.id,
        strategyTitle: "راهبرد تست escalate",
        strategyKey: "strategy-escalate-test",
        startedAt: NOW,
        endedAt: NOW,
        outcome: "FAILED",
        failureCategory: "TECHNICAL",
        failureReason: "شکست واقعی برای تست",
        failureConfidence: "LOW",
        failureTemporality: "DEFINITIVE",
      },
    });

    const first = await agentTick(userD.id, { tz: TZ, todayIso: TODAY, now: NOW });
    const types = first.autoActions.map((a) => a.type);
    expect(types).toContain("PLAN_ENSURED");
    expect(types).toContain("DEADLINE_WARNING");
    expect(types).toContain("SUPERVISION_REPORT");
    expect(first.autoActions).toHaveLength(3);
    expect(first.actionsUsedToday).toBe(3); // the report counts against the SAME cap
    expect(first.actionsCapToday).toBe(3);

    // The notification body is built from REAL rows only:
    const report = await db.notification.findFirst({
      where: { userId: userD.id, type: "SYSTEM", relatedId: `agent-supervision-${TODAY}` },
    });
    expect(report).not.toBeNull();
    expect(report!.title).toBe("گزارش ناظر ایجنت");
    expect(report!.body).toContain("وظیفهٔ عقب‌افتاده"); // briefing.overdueTasks === 1
    expect(report!.body).toContain("راهبرد نیازمند تصمیم شما"); // the real escalation
    expect(report!.linkUrl).toBe("/adaptive"); // escalated → the decision page
    expect(report!.body).not.toContain("null");
    expect(report!.body).not.toContain("NaN");

    const audits = await db.auditLog.findMany({ where: { userId: userD.id, action: "agent.supervision_report" } });
    expect(audits).toHaveLength(1);
    expect(audits[0]!.meta).toContain("escalatedTasks");

    // Second tick the same day: cap reached → honest skip, no duplicates.
    const second = await agentTick(userD.id, { tz: TZ, todayIso: TODAY, now: NOW });
    expect(second.autoActions).toHaveLength(0);
    expect(second.skipped.capReached).toBe(true);
    const reportsAfter = await db.notification.count({
      where: { userId: userD.id, type: "SYSTEM", relatedId: `agent-supervision-${TODAY}` },
    });
    expect(reportsAfter).toBe(1); // ONE per day — dedupe holds

    // A NEW day resets the counter and the per-day dedupe keys change too:
    // the report for the new day is a NEW honest report (the dedupe is
    // per-day by construction — agent-supervision-<today>).
    const tomorrow = "2026-12-16";
    const nextDay = await agentTick(userD.id, { tz: TZ, todayIso: tomorrow, now: NOW });
    expect(nextDay.autoActions.map((a) => a.type)).toContain("SUPERVISION_REPORT");
    // plan + deadline warning + report — the fresh day runs its own full set.
    expect(nextDay.autoActions).toHaveLength(3);
    expect(nextDay.actionsUsedToday).toBe(3);
  });

  it("OPERATOR never receives the supervision report", async () => {
    await db.userSettings.update({
      where: { userId: userE.id },
      data: { agentMode: "OPERATOR", agentActionsDate: "", agentActionsCount: 0, agentPrefs: JSON.stringify({ maxActionsPerDay: 6, quietStartHour: 23, quietEndHour: 6 }) },
    });
    const result = await agentTick(userE.id, { tz: TZ, todayIso: TODAY, now: NOW });
    expect(result.autoActions.map((a) => a.type)).toContain("DEADLINE_WARNING");
    expect(result.autoActions.map((a) => a.type)).not.toContain("SUPERVISION_REPORT");
    const reports = await db.notification.count({ where: { userId: userE.id, relatedId: `agent-supervision-${TODAY}` } });
    expect(reports).toBe(0);
  });

  it("the kill fuse stops the in-flight supervision report like every auto action", async () => {
    await db.userSettings.update({
      where: { userId: userE.id },
      data: { agentMode: "SUPERVISOR", agentActionsDate: "", agentActionsCount: 0, agentKilledAt: NOW, agentKillReason: "قطع در تست" },
    });
    const result = await agentTick(userE.id, { tz: TZ, todayIso: TODAY, now: NOW });
    expect(result.killed).toBe(true);
    expect(result.mode).toBe("OFF");
    expect(result.autoActions).toHaveLength(0);
    const reports = await db.notification.count({ where: { userId: userE.id, relatedId: `agent-supervision-${TODAY}` } });
    expect(reports).toBe(0);
    await db.userSettings.update({ where: { userId: userE.id }, data: { agentKilledAt: null, agentKillReason: "" } });
  });
});

describe("mode normalization — the canonical write contract", () => {
  it("setAgentMode normalizes the legacy PILOT input to OPERATOR and audits the request", async () => {
    const result = await setAgentMode(userC.id, "PILOT");
    expect(result.mode).toBe("OPERATOR");
    const settings = await db.userSettings.findUniqueOrThrow({ where: { userId: userC.id } });
    expect(settings.agentMode).toBe("OPERATOR"); // canonical stored — no legacy residue
    const audit = await db.auditLog.findFirst({
      where: { userId: userC.id, action: "agent.mode_changed" },
      orderBy: { createdAt: "desc" },
    });
    expect(audit).not.toBeNull();
    const meta = JSON.parse(audit!.meta);
    expect(meta.to).toBe("OPERATOR");
    expect(meta.requested).toBe("PILOT"); // the audit is honest about what was asked
  });

  it("rearmAgent normalizes the legacy PILOT input to OPERATOR", async () => {
    await db.userSettings.update({
      where: { userId: userE.id },
      data: { agentKilledAt: NOW, agentKillReason: "قطع برای تست بازنشانی" },
    });
    const result = await rearmAgent(userE.id, "PILOT");
    expect(result.mode).toBe("OPERATOR");
    const settings = await db.userSettings.findUniqueOrThrow({ where: { userId: userE.id } });
    expect(settings.agentMode).toBe("OPERATOR");
    expect(settings.agentKilledAt).toBeNull();
  });

  it("the sweep candidate set carries the canonical tiers AND the legacy stored values", () => {
    // OBSERVER is deliberately absent — the tier performs zero writes, a
    // scheduled tick would leave nothing durable (agent page poll serves it).
    expect(ACTIVE_AGENT_MODES).toEqual(["ADVISOR", "COPILOT", "OPERATOR", "SUPERVISOR"]);
    // Legacy stored rows must still be sweep candidates — the engine
    // normalizes them per tick.
    expect(Object.keys(AGENT_LEGACY_MODE_ALIASES)).toContain("PILOT");
  });
});
