/**
 * Integration — Failure Intelligence (the cross-source failure layer).
 *
 * Through the REAL module against the REAL database: past-day plan items
 * that were planned and never done (today's pending are NOT failures), the
 * chronic avoided task, the two-half miss-rate trend, blocked/overdue work,
 * agent suggestions rejected and rotting pending, and failed strategy
 * attempts with their dominant category. Then through the REAL route
 * handler: the 401 for anonymous callers, and the one-user scope — a
 * stranger's report is all honest zeros, never another user's failures.
 */
import { beforeAll, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { hashPassword } from "@/lib/auth/password";
import { signSession } from "@/lib/auth/session";
import { dayStringInTz, addDays } from "@/lib/time";
import { failureIntelligence } from "@/modules/execution/failure-intelligence";

const state = vi.hoisted(() => ({ token: "" }));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (name === "fos_session" ? { value: state.token } : undefined),
  }),
}));

import { GET } from "@/app/api/insights/failures/route";

const TZ = "Asia/Tehran";
const stamp = Date.now();

let owner: { id: string; email: string };
let stranger: { id: string };
let projectId: string;
let chronicTask: { id: string };
let today = "";

beforeAll(async () => {
  today = dayStringInTz(new Date(), TZ);
  const email = `failure-intel-${stamp}@focusos.local`;
  owner = await db.user.create({
    data: {
      email,
      name: "Failure Intel Owner",
      passwordHash: await hashPassword("Password123"),
      settings: { create: { timezone: TZ, dailyCapacityMinutes: 180 } },
    },
  });
  stranger = await db.user.create({
    data: {
      email: `failure-stranger-${stamp}@focusos.local`,
      name: "Stranger",
      passwordHash: await hashPassword("Password123"),
      settings: { create: { timezone: TZ, dailyCapacityMinutes: 180 } },
    },
  });
  projectId = (
    await db.project.create({
      data: { userId: owner.id, title: "پروژه هوش شکست", role: "MAIN", status: "ACTIVE" },
    })
  ).id;
  chronicTask = await db.task.create({
    data: { userId: owner.id, projectId, title: "کار مزمن", priority: "HIGH", estimatedMinutes: 30 },
  });

  // Eight past plan days. First half (D-8..D-5): the chronic task missed,
  // three companions done (miss rate 1/4). Second half (D-4..D-1): everything
  // missed (miss rate 4/4). The trend must read WORSENING. One rest day
  // (D-5) sits in the first half with zero items — a rest day is not a
  // failure day, but it IS a planned day.
  for (let i = 8; i >= 1; i -= 1) {
    const date = addDays(today, -i);
    const restDay = i === 5;
    const inFirstHalf = i >= 5;
    await db.dailyPlan.create({
      data: {
        userId: owner.id,
        date,
        capacityMinutes: 180,
        isRestDay: restDay,
        items: restDay
          ? { create: [] }
          : {
              create: [
                {
                  taskId: chronicTask.id,
                  title: "کار مزمن",
                  plannedMinutes: 30,
                  order: 0,
                  done: false,
                  source: "SYSTEM",
                },
                {
                  title: `همراه اول — روز ${i}`,
                  plannedMinutes: 30,
                  order: 1,
                  done: inFirstHalf,
                  source: "SYSTEM",
                },
                {
                  title: `همراه دوم — روز ${i}`,
                  plannedMinutes: 30,
                  order: 2,
                  done: inFirstHalf,
                  source: "SYSTEM",
                },
                {
                  title: `انتخاب خودم — روز ${i}`,
                  plannedMinutes: 15,
                  order: 3,
                  done: inFirstHalf,
                  source: "USER",
                },
              ],
            },
      },
    });
  }

  // Task health: three BLOCKED, five overdue-and-open.
  for (let b = 0; b < 3; b += 1) {
    await db.task.create({
      data: { userId: owner.id, projectId, title: `مسدود ${b}`, status: "BLOCKED" },
    });
  }
  for (let o = 0; o < 5; o += 1) {
    await db.task.create({
      data: {
        userId: owner.id,
        projectId,
        title: `گذشته‌ازمهلت ${o}`,
        status: "TODO",
        dueDate: new Date(Date.now() - (o + 1) * 24 * 3600 * 1000),
      },
    });
  }

  // Agent ledger: 3 rejected, 1 executed inside the window; 2 pending for
  // ten days (stale).
  for (const k of [1, 2, 3]) {
    await db.agentAction.create({
      data: { userId: owner.id, type: "PLAN_SUGGESTION", status: "REJECTED", dedupeKey: `fi-rej-${k}-${stamp}` },
    });
  }
  await db.agentAction.create({
    data: { userId: owner.id, type: "PLAN_SUGGESTION", status: "EXECUTED", dedupeKey: `fi-exe-1-${stamp}` },
  });
  await db.agentAction.create({
    data: {
      userId: owner.id,
      type: "PLAN_SUGGESTION",
      status: "PENDING",
      dedupeKey: `fi-stale-1-${stamp}`,
      createdAt: new Date(Date.now() - 10 * 24 * 3600 * 1000),
    },
  });
  await db.agentAction.create({
    data: {
      userId: owner.id,
      type: "PLAN_SUGGESTION",
      status: "PENDING",
      dedupeKey: `fi-stale-2-${stamp}`,
      createdAt: new Date(Date.now() - 10 * 24 * 3600 * 1000),
    },
  });

  // Strategy ledger: three FAILED attempts, two of them PLANNING_ERROR.
  for (const [idx, category] of ["PLANNING_ERROR", "PLANNING_ERROR", "TECHNICAL"].entries()) {
    await db.strategyAttempt.create({
      data: {
        userId: owner.id,
        taskId: chronicTask.id,
        projectId,
        strategyTitle: `راهبرد ${idx}`,
        strategyKey: `fi-strategy-${idx}-${stamp}`,
        outcome: "FAILED",
        failureCategory: category,
        failureReason: "دلیل ثبت‌شدهٔ واقعی",
        failureEvidence: "شاهد ثبت‌شدهٔ واقعی",
        minutesSpent: 30,
      },
    });
  }
});

describe("failureIntelligence — the module over real rows", () => {
  const report = () => failureIntelligence(owner.id, TZ, 30);

  it("counts past-day misses only, split by source, with the honest miss rate", async () => {
    const r = await report();
    expect(r.plans.daysWithPlan).toBe(8);
    expect(r.plans.restDays).toBe(1);
    // 7 item-bearing days × 4 items = 28 planned; done = first-half 3×4 = 12
    expect(r.plans.planned).toBe(28);
    // done = 3 item-bearing first-half days (D-8, D-7, D-6 — D-5 is the REST
    // day with zero items) × 3 companions = 9
    expect(r.plans.done).toBe(9);
    expect(r.plans.missed).toBe(19);
    expect(r.plans.missRate).toBe(Math.round((19 / 28) * 100) / 100);
    // bySource: SYSTEM = 7 item-days × 3 = 21 planned, 6 done, 15 missed; USER = 7 planned, 3 done, 4 missed
    expect(r.bySource.SYSTEM).toEqual({ planned: 21, done: 6, missed: 15 });
    expect(r.bySource.USER).toEqual({ planned: 7, done: 3, missed: 4 });
  });

  it("finds the chronic avoided task with its exact miss count", async () => {
    const r = await report();
    const chronic = r.chronicMissedTasks.find((t) => t.taskId === chronicTask.id);
    expect(chronic).toBeTruthy();
    expect(chronic!.missedDays).toBe(7);
    expect(chronic!.doneCount).toBe(0);
    expect(chronic!.title).toBe("کار مزمن");
  });

  it("reports blocked/overdue counts from the real task ledger", async () => {
    const r = await report();
    expect(r.tasks.blocked).toBe(3);
    expect(r.tasks.overdue).toBe(5);
    expect(r.tasks.total).toBeGreaterThanOrEqual(9);
  });

  it("reads the agent ledger: rejections, executions, stale pendings", async () => {
    const r = await report();
    expect(r.agent.rejected).toBe(3);
    expect(r.agent.executed).toBe(1);
    expect(r.agent.pendingStale).toBe(2);
  });

  it("aggregates failed attempts with the dominant category first", async () => {
    const r = await report();
    expect(r.attempts.failed).toBe(3);
    expect(r.attempts.topCategories[0]?.category).toBe("PLANNING_ERROR");
    expect(r.attempts.topCategories[0]?.count).toBe(2);
    expect(r.attempts.topCategories[0]?.label).toBe("خطای برنامه‌ریزی");
  });

  it("reads the worsening trend across the two halves of the window", async () => {
    const r = await report();
    expect(r.trend.direction).toBe("WORSENING");
    expect(r.trend.firstHalfMissRate).toBeLessThan(r.trend.secondHalfMissRate);
  });

  it("fires the data-backed patterns with real evidence", async () => {
    const r = await report();
    const ids = r.patterns.map((p) => p.id);
    expect(ids).toContain("MISS_RATE_HIGH");
    expect(ids).toContain("CHRONIC_AVOIDED_TASK");
    expect(ids).toContain("OVERDUE_BACKLOG");
    expect(ids).toContain("AGENT_REJECTED_STREAK");
    expect(ids).toContain("STALE_PENDING_ACTIONS");
    expect(ids).toContain("STRATEGY_FAILURE_DOMINANT");
    expect(ids).toContain("TREND_WORSENING");
    // A HIGH always leads.
    expect(r.patterns[0].severity).toBe("HIGH");
    for (const p of r.patterns) {
      expect(p.evidence.length).toBeGreaterThan(10);
      expect(p.recommendation.length).toBeGreaterThan(10);
    }
    // No rest-avoidance: one rest day in eight is honest rest.
    expect(ids).not.toContain("REST_AVOIDANCE");
  });

  it("clamps a garbage window to the honest bounds (7..90)", async () => {
    const tiny = await failureIntelligence(owner.id, TZ, 1);
    expect(tiny.windowDays).toBe(7);
    const huge = await failureIntelligence(owner.id, TZ, 500);
    expect(huge.windowDays).toBe(90);
  });

  it("derives the §5.4 momentum ledger from the real rows (P2-W8)", async () => {
    const r = await report();
    // 9 done plan items, no time entries, no completed tasks → 9 real markers.
    expect(r.momentum.donePlanItems).toBe(9);
    expect(r.momentum.timeEntries).toBe(0);
    expect(r.momentum.completedTasks).toBe(0);
    expect(r.momentum.markers).toBe(9);
    expect(r.momentum.accountAgeDays).toBeLessThanOrEqual(1);
    expect(r.momentum.lastActivityAt).not.toBeNull();
    // The MAIN+ACTIVE project's window ledger: 9 tasks created this window,
    // 0 completed — the scope-expansion evidence is REAL, not assumed.
    expect(r.momentum.scope).toEqual({ projectId, created: 9, completed: 0 });
    expect(r.momentum.smallestOpenTask?.estimatedMinutes).toBe(30);
    // An active account must never carry a silence verdict.
    const ids = r.patterns.map((p) => p.id);
    expect(ids).not.toContain("INACTIVITY_SILENCE");
    expect(ids).not.toContain("SILENT_START");
    expect(ids).not.toContain("EMPTY_LEDGER");
    expect(ids).toContain("SCOPE_EXPANSION");
  });
});

describe("failureIntelligence — one-user scope", () => {
  it("a stranger sees all honest zeros and the honest empty-ledger verdict, never the owner's failures", async () => {
    const r = await failureIntelligence(stranger.id, TZ, 30);
    expect(r.plans.planned).toBe(0);
    expect(r.plans.missed).toBe(0);
    expect(r.tasks.total).toBe(0);
    expect(r.tasks.overdue).toBe(0);
    expect(r.agent.rejected).toBe(0);
    expect(r.attempts.failed).toBe(0);
    expect(r.chronicMissedTasks).toHaveLength(0);
    // P2-W8: zero real markers is NOT health anymore — a brand-new quiet
    // account gets the honest EMPTY_LEDGER verdict, exactly one pattern.
    expect(r.momentum.markers).toBe(0);
    expect(r.patterns).toHaveLength(1);
    expect(r.patterns[0].id).toBe("EMPTY_LEDGER");
    // And none of the owner's data-backed patterns may leak into it.
    const ownerReport = await failureIntelligence(owner.id, TZ, 30);
    for (const p of ownerReport.patterns) {
      expect(r.patterns.map((x) => x.id)).not.toContain(p.id);
    }
  });
});

describe("GET /api/insights/failures — the real route handler", () => {
  function req(url: string): NextRequest {
    return new NextRequest(`http://localhost${url}`);
  }

  it("an anonymous caller gets the honest 401", async () => {
    state.token = "";
    const res = await GET(req("/api/insights/failures"));
    expect(res.status).toBe(401);
    const body = await res.json();
    expect(body.ok).toBe(false);
  });

  it("the owner gets their own report through the ok envelope", async () => {
    state.token = await signSession(owner.id, 0);
    const res = await GET(req("/api/insights/failures"));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.ok).toBe(true);
    expect(body.data.plans.planned).toBe(28);
    expect(body.data.patterns.length).toBeGreaterThan(1);
  });

  it("a garbage windowDays query falls back to the default instead of crashing", async () => {
    state.token = await signSession(owner.id, 0);
    const res = await GET(req("/api/insights/failures?windowDays=abc"));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.data.windowDays).toBe(30);
  });
});
