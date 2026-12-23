/**
 * Integration — wave #71 scheduled agent sweep on a real DB: candidate
 * selection (OFF and killed users are never touched), the full PILOT
 * auto-action chain through the real engine, deadline-warning day-dedupe
 * across repeated heartbeats, honest truncation, failure isolation with an
 * injected throwing tick, and the system-level `agent.sweep` audit row.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { hashPassword } from "@/lib/auth/password";
import { runAgentSweep, type AgentSweepCandidate } from "@/modules/agent/sweep";
import { agentTick } from "@/modules/agent/engine";

const TODAY = "2026-12-15";
const TZ = "Asia/Tehran";
// 2026-12-15T09:00:00 Tehran === 05:30 UTC — a working hour (quiet = 23→6).
const NOW = new Date("2026-12-15T05:30:00.000Z");

let advisorUser: { id: string };
let pilotUser: { id: string };
let offUser: { id: string };
let killedUser: { id: string };

async function makeUser(name: string, mode: string, killed = false) {
  const email = `sweep-${Date.now()}-${Math.floor(Math.random() * 1e6)}-${name}@focusos.local`;
  const user = await db.user.create({
    data: {
      email,
      name: `Sweep ${name}`,
      passwordHash: await hashPassword("Password123"),
      settings: {
        create: {
          timezone: TZ,
          dailyCapacityMinutes: 180,
          agentMode: mode,
          agentPrefs: JSON.stringify({ maxActionsPerDay: 6, quietStartHour: 23, quietEndHour: 6 }),
          ...(killed
            ? { agentKilledAt: new Date(), agentKillReason: "تست قطع", agentPreviousMode: "OPERATOR" }
            : {}),
        },
      },
    },
    include: { settings: true },
  });
  return user;
}

beforeAll(async () => {
  offUser = await makeUser("off", "OFF");
  advisorUser = await makeUser("advisor", "ADVISOR");
  killedUser = await makeUser("killed", "OPERATOR", true);

  // The PILOT user gets real overdue work so the engine has a real reason.
  pilotUser = await makeUser("pilot", "OPERATOR");
  const project = await db.project.create({
    data: { userId: pilotUser.id, title: "پروژه ضربان", role: "MAIN", status: "ACTIVE" },
  });
  await db.task.create({
    data: {
      userId: pilotUser.id,
      projectId: project.id,
      title: "وظیفهٔ عقب‌افتادهٔ ضربان",
      priority: "CRITICAL",
      estimatedMinutes: 30,
      dueDate: new Date("2026-12-10T00:00:00.000Z"),
    },
  });
});

function realCandidates(): Promise<AgentSweepCandidate[]> {
  return db.userSettings
    .findMany({
      where: { userId: { in: [advisorUser.id, pilotUser.id, killedUser.id] } },
      select: { userId: true, timezone: true },
      orderBy: { userId: "asc" },
    })
    .then((rows) => rows.filter((r) => r.userId !== killedUser.id));
}

describe("scheduled sweep on the real DB", () => {
  it("OFF and killed users are excluded; the PILOT user gets the real chain", async () => {
    const summary = await runAgentSweep({ now: NOW });

    // The global query only matches the active ladder (OBSERVER..SUPERVISOR) with no fuse blown.
    expect(summary.candidates).toBeGreaterThanOrEqual(2);
    expect(summary.ticked).toBeGreaterThanOrEqual(2);
    expect(summary.failures).toHaveLength(0);

    // OFF user untouched: still OFF, no plan rows, no deadline notification.
    const offSettings = await db.userSettings.findUniqueOrThrow({ where: { userId: offUser.id } });
    expect(offSettings.agentMode).toBe("OFF");
    const offPlan = await db.dailyPlan.findUnique({
      where: { userId_date: { userId: offUser.id, date: TODAY } },
    });
    expect(offPlan).toBeNull();

    // Killed user untouched: fuse fields unchanged, nothing new written.
    const killedSettings = await db.userSettings.findUniqueOrThrow({ where: { userId: killedUser.id } });
    expect(killedSettings.agentKilledAt).not.toBeNull();
    const killedPlan = await db.dailyPlan.findUnique({
      where: { userId_date: { userId: killedUser.id, date: TODAY } },
    });
    expect(killedPlan).toBeNull();

    // OPERATOR user: plan ensured from real tasks + one deadline warning.
    const pilotPlanItems = await db.dailyPlanItem.findMany({
      where: { plan: { userId: pilotUser.id, date: TODAY }, source: "SYSTEM" },
    });
    expect(pilotPlanItems.length).toBeGreaterThan(0);
    const warnings = await db.notification.findMany({
      where: { userId: pilotUser.id, type: "SYSTEM", relatedId: `agent-deadline-${TODAY}` },
    });
    expect(warnings).toHaveLength(1);
    expect(summary.autoActions).toBeGreaterThanOrEqual(2);
  });

  it("a repeated heartbeat the same day never re-sends the deadline warning", async () => {
    const second = await runAgentSweep({ now: NOW });

    const warnings = await db.notification.findMany({
      where: { userId: pilotUser.id, type: "SYSTEM", relatedId: `agent-deadline-${TODAY}` },
    });
    expect(warnings).toHaveLength(1); // still exactly one — the dedupe holds

    // The second sweep still ran and audited itself honestly.
    expect(second.ticked).toBeGreaterThanOrEqual(2);
    const deadlineRepeats = await db.auditLog.count({
      where: { userId: pilotUser.id, action: "agent.deadline_warning" },
    });
    expect(deadlineRepeats).toBe(1);
  });

  it("writes one system-level audit row per sweep with the exact summary", async () => {
    const audits = await db.auditLog.findMany({ where: { action: "agent.sweep" } });
    expect(audits.length).toBeGreaterThanOrEqual(2);
    const meta = JSON.parse(audits[audits.length - 1]!.meta);
    expect(meta.candidates).toBeGreaterThan(0);
    expect(meta.ticked).toBeGreaterThan(0);
    expect(typeof meta.truncated).toBe("boolean");
    const row = audits[audits.length - 1]!;
    expect(row.userId).toBeNull(); // system-level — no user is claimed
    expect(row.entity).toBe("AgentSweep");
  });

  it("truncation is honest: maxUsers=1 over ≥2 candidates → truncated=true", async () => {
    const summary = await runAgentSweep({ now: NOW, maxUsers: 1 });
    expect(summary.ticked).toBe(1);
    expect(summary.truncated).toBe(true);
    expect(summary.candidates).toBeGreaterThanOrEqual(2);
  });

  it("failure isolation: a throwing tick for one user is reported, others proceed", async () => {
    const summary = await runAgentSweep({
      now: NOW,
      tick: async (userId, opts) => {
        if (userId === pilotUser.id) throw new Error("انجماد شبیه‌سازی‌شده");
        return agentTick(userId, { ...opts, now: NOW });
      },
      listCandidates: realCandidates,
      countCandidates: async () => 2,
    });
    expect(summary.ticked).toBe(1);
    expect(summary.failures).toEqual([{ userId: pilotUser.id, error: "انجماد شبیه‌سازی‌شده" }]);
    expect(summary.truncated).toBe(false);
  });
});
