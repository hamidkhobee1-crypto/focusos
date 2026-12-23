/**
 * Integration — hardening wave: the REAL agent approval flow on a real DB.
 * COPILOT proposes (a PENDING AgentAction row + exactly one notification),
 * the user approves (items are created, idempotent) or rejects (nothing
 * executes), a double-click approve executes exactly once (CAS), a SUPERVISOR
 * tick drains its own backlog, and cross-user isolation holds at the route
 * boundary. This is the server-side truth that replaced the old client-side
 * "confirmation" claim.
 */
import { beforeAll, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { hashPassword } from "@/lib/auth/password";
import { signSession } from "@/lib/auth/session";
import { agentTick } from "@/modules/agent/engine";
import { executeAgentAction, rejectAgentAction } from "@/modules/agent/actions";
import { dayStringInTz } from "@/lib/time";

const state = vi.hoisted(() => ({ token: "" }));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (name === "fos_session" ? { value: state.token } : undefined),
  }),
}));

import { POST as approvePOST } from "@/app/api/agent/actions/[id]/approve/route";
import { POST as rejectPOST } from "@/app/api/agent/actions/[id]/reject/route";
import { GET as actionsGET } from "@/app/api/agent/actions/route";

const TODAY = "2026-12-15";
const TZ = "Asia/Tehran";
// The approve route recomputes the day server-side (the REAL today in the
// user's tz) — approving means "do it now", not "backdate it". The test
// asserts against that same recomputed day.
const REAL_TODAY = dayStringInTz(new Date(), TZ);
// 2026-12-15T09:00:00 Tehran === 05:30 UTC — a working hour (quiet = 23→6).
const NOW = new Date("2026-12-15T05:30:00.000Z");

let copilotUser: { id: string };
let supervisorUser: { id: string };
let otherUser: { id: string };

async function makeUser(name: string, mode: string) {
  const email = `actions-${Date.now()}-${Math.floor(Math.random() * 1e6)}-${name}@focusos.local`;
  return db.user.create({
    data: {
      email,
      name: `Actions ${name}`,
      passwordHash: await hashPassword("Password123"),
      settings: {
        create: {
          timezone: TZ,
          dailyCapacityMinutes: 180,
          agentMode: mode,
          agentPrefs: JSON.stringify({ maxActionsPerDay: 6, quietStartHour: 23, quietEndHour: 6 }),
        },
      },
    },
    include: { settings: true },
  });
}

async function seedOpenTask(userId: string, title: string) {
  const project = await db.project.create({
    data: { userId, title: `پروژهٔ ${title}`, role: "MAIN", status: "ACTIVE" },
  });
  return db.task.create({
    data: { userId, projectId: project.id, title, priority: "HIGH", estimatedMinutes: 30 },
  });
}

function actionReq(path: string, body?: unknown) {
  return new NextRequest(`http://localhost${path}`, {
    method: body === undefined ? "GET" : "POST",
    headers: { "content-type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

async function callAs(userId: string, path: string, body?: unknown) {
  state.token = await signSession(userId, 0);
  if (path === "/api/agent/actions") return actionsGET(actionReq(path));
  if (path.endsWith("/approve")) return approvePOST(actionReq(path, body ?? {}), { params: Promise.resolve({ id: path.split("/")[4] }) });
  return rejectPOST(actionReq(path, body ?? {}), { params: Promise.resolve({ id: path.split("/")[4] }) });
}

beforeAll(async () => {
  copilotUser = await makeUser("copilot", "COPILOT");
  supervisorUser = await makeUser("supervisor", "SUPERVISOR");
  otherUser = await makeUser("other", "OPERATOR");
  await seedOpenTask(copilotUser.id, "وظیفهٔ هم‌خلبان");
  await seedOpenTask(supervisorUser.id, "وظیفهٔ ناظر");
  await seedOpenTask(otherUser.id, "وظیفهٔ دیگر");
});

describe("COPILOT — the real proposal queue", () => {
  it("a COPILOT tick PROPOSES: one PENDING row, one notification, zero plan items", async () => {
    const result = await agentTick(copilotUser.id, { tz: TZ, todayIso: TODAY, now: NOW });
    expect(result.autoActions.map((a) => a.type)).toEqual(["PLAN_ENSURED"]);
    expect(result.autoActions[0]!.detail).toContain("پیشنهاد");

    const proposals = await db.agentAction.findMany({ where: { userId: copilotUser.id } });
    expect(proposals).toHaveLength(1);
    expect(proposals[0]!.status).toBe("PENDING");
    expect(proposals[0]!.type).toBe("PLAN_ENSURED");
    const payload = JSON.parse(proposals[0]!.payloadJson) as Array<{ taskId: string }>;
    expect(payload.length).toBeGreaterThan(0);

    const plan = await db.dailyPlan.findUnique({ where: { userId_date: { userId: copilotUser.id, date: TODAY } } });
    expect(plan).toBeNull(); // a proposal is NOT an execution

    const notifications = await db.notification.findMany({
      where: { userId: copilotUser.id, relatedId: `agent-propose-${TODAY}` },
    });
    expect(notifications).toHaveLength(1);
  });

  it("a repeated COPILOT tick the same day does NOT stack a second proposal", async () => {
    const before = await db.agentAction.count({ where: { userId: copilotUser.id } });
    await agentTick(copilotUser.id, { tz: TZ, todayIso: TODAY, now: NOW });
    const after = await db.agentAction.count({ where: { userId: copilotUser.id } });
    expect(after).toBe(before); // the daily claim holds
  });

  it("approve through the real route creates the items exactly once (CAS + unique guard)", async () => {
    const proposal = await db.agentAction.findFirstOrThrow({ where: { userId: copilotUser.id, status: "PENDING" } });

    const res = await callAs(copilotUser.id, `/api/agent/actions/${proposal.id}/approve`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean; data: { executed: boolean; created: number } };
    expect(body.ok).toBe(true);
    expect(body.data.executed).toBe(true);
    expect(body.data.created).toBeGreaterThan(0);

    const items = await db.dailyPlanItem.findMany({
      where: { plan: { userId: copilotUser.id, date: REAL_TODAY }, source: "SYSTEM" },
    });
    expect(items.length).toBe(body.data.created);

    // Double approve: honest no-op — executed:false, nothing new.
    const res2 = await callAs(copilotUser.id, `/api/agent/actions/${proposal.id}/approve`);
    const body2 = (await res2.json()) as { ok: boolean; data: { executed: boolean } };
    expect(body2.data.executed).toBe(false);
    const itemsAfter = await db.dailyPlanItem.findMany({
      where: { plan: { userId: copilotUser.id, date: REAL_TODAY }, source: "SYSTEM" },
    });
    expect(itemsAfter).toHaveLength(items.length);
  });

  it("cross-user isolation: another user cannot approve someone else's proposal", async () => {
    const proposal = await db.agentAction.create({
      data: {
        userId: copilotUser.id,
        type: "PLAN_ENSURED",
        payloadJson: "[]",
        detail: "تست ایزولاسیون",
      },
    });
    const res = await callAs(otherUser.id, `/api/agent/actions/${proposal.id}/approve`);
    expect(res.status).toBe(404); // ownership precheck — not found FOR THEM
    const row = await db.agentAction.findUniqueOrThrow({ where: { id: proposal.id } });
    expect(row.status).toBe("PENDING"); // untouched
  });

  it("reject marks the proposal REJECTED and the queue endpoint only shows PENDING", async () => {
    const res = await callAs(copilotUser.id, "/api/agent/actions");
    const list = (await res.json()) as { ok: boolean; data: { actions: Array<{ id: string }> } };
    const pendingBefore = list.data.actions.length;
    const target = list.data.actions[0]!.id;

    const rej = await callAs(copilotUser.id, `/api/agent/actions/${target}/reject`);
    expect(rej.status).toBe(200);
    const row = await db.agentAction.findUniqueOrThrow({ where: { id: target } });
    expect(row.status).toBe("REJECTED");
    expect(row.decidedAt).not.toBeNull();

    const list2 = (await callAs(copilotUser.id, "/api/agent/actions").then((r) => r.json())) as {
      data: { actions: Array<{ id: string }> };
    };
    expect(list2.data.actions.length).toBe(pendingBefore - 1);
    // Service-level reject of an already-decided row is an honest no-op.
    const again = await rejectAgentAction(copilotUser.id, target, {});
    expect(again.rejected).toBe(false);
  });
});

describe("SUPERVISOR — drains its own backlog", () => {
  it("a SUPERVISOR tick executes the PENDING proposal automatically, within caps", async () => {
    // Seed a pending proposal directly (as if the user had been COPILOT before).
    const task = await db.task.findFirstOrThrow({ where: { userId: supervisorUser.id } });
    const proposal = await db.agentAction.create({
      data: {
        userId: supervisorUser.id,
        type: "PLAN_ENSURED",
        payloadJson: JSON.stringify([{ taskId: task.id, title: task.title, plannedMinutes: 30, score: 10, reasons: ["تست"] }]),
        detail: "پیشنهاد منتظر ناظر",
      },
    });
    const result = await agentTick(supervisorUser.id, { tz: TZ, todayIso: TODAY, now: NOW });
    expect(result.autoActions.map((a) => a.type)).toContain("PLAN_ENSURED");

    const row = await db.agentAction.findUniqueOrThrow({ where: { id: proposal.id } });
    expect(row.status).toBe("EXECUTED");
    expect(row.executedAt).not.toBeNull();
    const items = await db.dailyPlanItem.findMany({
      where: { plan: { userId: supervisorUser.id, date: TODAY }, source: "SYSTEM" },
    });
    expect(items.length).toBeGreaterThan(0);
    // The drained proposal must NOT also trigger a second auto plan block
    // (the runtime flag) — exactly one PLAN_ENSURED autoAction.
    expect(result.autoActions.filter((a) => a.type === "PLAN_ENSURED")).toHaveLength(1);
  });

  it("the direct executor refuses non-allowlisted types (source of truth: AGENT_ACTION_TYPES)", async () => {
    const action = await db.agentAction.create({
      data: { userId: supervisorUser.id, type: "MADE_UP_TYPE", payloadJson: "[]", status: "PENDING" },
    });
    await expect(
      executeAgentAction(supervisorUser.id, action.id, { today: TODAY, capacityMinutes: 180 })
    ).rejects.toMatchObject({ status: 400, code: "ACTION_TYPE_NOT_ALLOWED" });
    const row = await db.agentAction.findUniqueOrThrow({ where: { id: action.id } });
    expect(row.status).toBe("PENDING");
  });
});
