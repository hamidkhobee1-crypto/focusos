/**
 * Integration — the COPILOT real approval flow (reconciliation wave 0.27.1-E).
 *
 * Before this wave the COPILOT tier's «اقدام با تأیید کاربر» was a client
 * side-only claim: the suggestion existed, but nothing persisted and nothing
 * could be confirmed server-side. Pinned here through the REAL engine + REAL
 * decision routes:
 *   1. a COPILOT tick with real suggestions persists ONE PENDING AgentAction
 *      (payload = the exact suggestions, bounded at 3), counts against the
 *      same daily cap, notifies and audits;
 *   2. a second tick the same day creates NO duplicate (unique dedupeKey is
 *      the authority — the honest once-per-day contract);
 *   3. ADVISOR and OBSERVER never create a pending row (tier matrix);
 *   4. a blown kill fuse aborts the pending write (fresh fuse re-check);
 *   5. approve flips PENDING→EXECUTED via CAS and lands the items in TODAY's
 *      plan exactly once (source USER); a second approve answers 409
 *      AGENT_STATE_CONCURRENT and the plan is verifiably unchanged;
 *   6. reject flips PENDING→REJECTED with zero plan writes;
 *   7. a foreign id is an honest 404 and the row is verifiably untouched;
 *   8. a foreign taskId in a (tampered) payload is dropped from execution,
 *      never linked;
 *   9. the list endpoint carries the real pending count.
 */
import { beforeAll, afterAll, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { hashPassword } from "@/lib/auth/password";
import { signSession } from "@/lib/auth/session";
import { agentTick } from "@/modules/agent/engine";

const state = { token: "" };
// The decision routes read the session through next/headers cookies():
import { vi } from "vitest";
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (name === "fos_session" ? { value: state.token } : undefined),
  }),
}));

import { GET as listActionsGET } from "@/app/api/agent/actions/route";
import { POST as approvePOST } from "@/app/api/agent/actions/[id]/approve/route";
import { POST as rejectPOST } from "@/app/api/agent/actions/[id]/reject/route";

const TODAY = "2026-12-16";
const TZ = "Asia/Tehran";
// 2026-12-16T09:00:00 Tehran === 05:30 UTC — a working hour (quiet = 23→6).
const NOW = new Date("2026-12-16T05:30:00.000Z");

let userA: { id: string; email: string };
let userB: { id: string; email: string };
let projectA: { id: string };
let taskHigh: { id: string };

async function makeUser(name: string) {
  const email = `copilot-${Date.now()}-${Math.floor(Math.random() * 1e6)}-${name}@focusos.local`;
  return db.user.create({
    data: {
      email,
      name: `Copilot ${name}`,
      passwordHash: await hashPassword("Password123"),
      settings: { create: { timezone: TZ, dailyCapacityMinutes: 180 } },
    },
    include: { settings: true },
  });
}

async function setMode(userId: string, mode: string) {
  await db.userSettings.update({ where: { userId }, data: { agentMode: mode } });
}

function listReq(url = "/api/agent/actions"): NextRequest {
  return new NextRequest(`http://localhost${url}`, {
    method: "GET",
    headers: { "x-forwarded-for": "192.0.2.90" },
  });
}

function decideReq(id: string, action: "approve" | "reject") {
  const req = new NextRequest(`http://localhost/api/agent/actions/${id}/${action}`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-forwarded-for": "192.0.2.91" },
  });
  return [req, { params: Promise.resolve({ id }) }] as const;
}

async function loginAs(userId: string) {
  const row = await db.user.findUniqueOrThrow({ where: { id: userId }, select: { sessionVersion: true } });
  state.token = await signSession(userId, row.sessionVersion);
}

function findPending(userId: string) {
  return db.agentAction.findFirst({ where: { userId, status: "PENDING" } });
}

beforeAll(async () => {
  userA = await makeUser("A");
  userB = await makeUser("B");
  projectA = await db.project.create({
    data: { userId: userA.id, title: "پروژه هم‌خلبان", role: "MAIN", status: "ACTIVE" },
  });
  taskHigh = await db.task.create({
    data: {
      userId: userA.id,
      projectId: projectA.id,
      title: "کار مهم هم‌خلبان",
      priority: "HIGH",
      estimatedMinutes: 40,
    },
  });
});

afterAll(async () => {
  await db.user.delete({ where: { id: userA.id } }).catch(() => undefined);
  await db.user.delete({ where: { id: userB.id } }).catch(() => undefined);
});

describe("COPILOT persists a real pending approval", () => {
  it("tier matrix: ADVISOR and OBSERVER never create a pending row", async () => {
    await setMode(userA.id, "ADVISOR");
    const advisor = await agentTick(userA.id, { tz: TZ, todayIso: TODAY, now: NOW });
    expect(advisor.recommendations.length).toBeGreaterThan(0);
    expect(await db.agentAction.count({ where: { userId: userA.id } })).toBe(0);

    await setMode(userA.id, "OBSERVER");
    const observer = await agentTick(userA.id, { tz: TZ, todayIso: TODAY, now: NOW });
    expect(observer.recommendations).toHaveLength(0);
    expect(await db.agentAction.count({ where: { userId: userA.id } })).toBe(0);
  });

  it("COPILOT tick persists ONE PENDING row with the exact payload, cap-counted, notified and audited", async () => {
    await setMode(userA.id, "COPILOT");
    const result = await agentTick(userA.id, { tz: TZ, todayIso: TODAY, now: NOW });
    expect(result.mode).toBe("COPILOT");
    expect(result.autoActions).toHaveLength(1);
    expect(result.autoActions[0]?.type).toBe("COPILOT_PENDING");
    expect(result.actionsUsedToday).toBe(1);

    const pending = await findPending(userA.id);
    expect(pending).not.toBeNull();
    expect(pending?.type).toBe("PLAN_SUGGESTION");
    expect(pending?.dedupeKey).toBe(`agent-copilot-${userA.id}-${TODAY}`);
    const payload = JSON.parse(pending?.payloadJson ?? "[]") as Array<{ taskId: string; title: string }>;
    expect(payload.length).toBeGreaterThan(0);
    expect(payload.length).toBeLessThanOrEqual(3);
    expect(payload[0]?.taskId).toBe(taskHigh.id); // the real top-ranked suggestion

    // One notification with the real dedupe key, one honest audit row:
    const notification = await db.notification.findFirst({
      where: { userId: userA.id, relatedId: pending?.dedupeKey },
    });
    expect(notification).not.toBeNull();
    const audit = await db.auditLog.findFirst({
      where: { userId: userA.id, action: "agent.copilot_pending_created", entityId: pending?.id },
    });
    expect(audit).not.toBeNull();

    // No plan writes yet — the suggestion is NOT auto-applied:
    expect(await db.dailyPlan.count({ where: { userId: userA.id } })).toBe(0);
  });

  it("a second tick the same day creates NO duplicate (unique dedupeKey is the authority)", async () => {
    const before = await db.agentAction.count({ where: { userId: userA.id } });
    const result = await agentTick(userA.id, { tz: TZ, todayIso: TODAY, now: NOW });
    expect(await db.agentAction.count({ where: { userId: userA.id } })).toBe(before);
    // The lost race is an honest no-op: no NEW auto-action, cap unchanged.
    expect(result.autoActions).toHaveLength(0);
    expect(result.actionsUsedToday).toBe(1);
  });
});

describe("the decision endpoints", () => {
  let pendingId = "";

  beforeAll(async () => {
    const pending = await findPending(userA.id);
    pendingId = pending!.id;
  });

  it("a blown kill fuse aborts the pending write — the fresh fuse re-check covers COPILOT too", async () => {
    // A fresh day so the once-per-day dedupe cannot mask the outcome:
    const DAY2 = "2026-12-18";
    const NOW3 = new Date("2026-12-18T05:30:00.000Z");
    await setMode(userA.id, "COPILOT");
    await agentTick(userA.id, { tz: TZ, todayIso: DAY2, now: NOW3 });
    const before = await db.agentAction.count({ where: { userId: userA.id } });
    // Blow the fuse the way the kill-switch door does, then tick again:
    await db.userSettings.update({
      where: { userId: userA.id },
      data: { agentKilledAt: new Date(), agentKillReason: "تست فیوز" },
    });
    const result = await agentTick(userA.id, { tz: TZ, todayIso: "2026-12-19", now: new Date("2026-12-19T05:30:00.000Z") });
    expect(result.killed).toBe(true);
    expect(result.killReason).toBe("تست فیوز");
    expect(await db.agentAction.count({ where: { userId: userA.id } })).toBe(before);
    // Clean up the fuse for the following tests (the column is non-nullable):
    await db.userSettings.update({
      where: { userId: userA.id },
      data: { agentKilledAt: null, agentKillReason: "" },
    });
  });

  it("a foreign id is an honest 404 and the row is verifiably untouched", async () => {
    await loginAs(userB.id);
    const res = await approvePOST(...decideReq(pendingId, "approve"));
    expect(res.status).toBe(404);
    const row = await db.agentAction.findUniqueOrThrow({ where: { id: pendingId } });
    expect(row.status).toBe("PENDING");
    expect(row.decidedAt).toBeNull();
  });

  it("reject flips PENDING→REJECTED via CAS with zero plan writes", async () => {
    await loginAs(userA.id);
    const res = await rejectPOST(...decideReq(pendingId, "reject"));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.ok).toBe(true);
    expect(body.data.rejected).toBe(true);
    const row = await db.agentAction.findUniqueOrThrow({ where: { id: pendingId } });
    expect(row.status).toBe("REJECTED");
    expect(row.decidedAt).not.toBeNull();
    expect(await db.dailyPlan.count({ where: { userId: userA.id } })).toBe(0);
    const audit = await db.auditLog.findFirst({
      where: { userId: userA.id, action: "agent.action_rejected", entityId: pendingId },
    });
    expect(audit).not.toBeNull();
    // A second reject loses the CAS race honestly:
    const res2 = await rejectPOST(...decideReq(pendingId, "reject"));
    expect(res2.status).toBe(409);
    const body2 = await res2.json();
    expect(body2.error?.code).toBe("AGENT_STATE_CONCURRENT");
  });

  it("approve executes the payload into TODAY's plan exactly once; double-approve is an honest 409", async () => {
    // A fresh tick on a NEW day (dedupeKey changes) for a fresh pending row:
    const TOMORROW = "2026-12-17";
    const NOW2 = new Date("2026-12-17T05:30:00.000Z");
    const result = await agentTick(userA.id, { tz: TZ, todayIso: TOMORROW, now: NOW2 });
    expect(result.autoActions.map((a) => a.type)).toContain("COPILOT_PENDING");
    const pending = await findPending(userA.id);
    expect(pending).not.toBeNull();

    await loginAs(userA.id);
    const res = await approvePOST(...decideReq(pending!.id, "approve"));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.data.approved).toBe(true);
    expect(body.data.itemsAdded).toBeGreaterThan(0);

    // The plan row exists for the day the server HONESTLY reports (the real
    // execution day — asserted from the response itself, never guessed):
    const approvedDate: string = body.data.date;
    const plan = await db.dailyPlan.findUnique({
      where: { userId_date: { userId: userA.id, date: approvedDate } },
      include: { items: true },
    });
    expect(plan).not.toBeNull();
    expect(plan!.items.length).toBeGreaterThan(0);
    for (const item of plan!.items) {
      expect(item.source).toBe("USER");
      expect(item.taskId).toBe(taskHigh.id); // ownership re-validated and linked
    }
    const row = await db.agentAction.findUniqueOrThrow({ where: { id: pending!.id } });
    expect(row.status).toBe("EXECUTED");
    expect(row.decidedAt).not.toBeNull();

    // Double-approve: the CAS loses honestly, the plan is verifiably unchanged:
    const itemCount = plan!.items.length;
    const res2 = await approvePOST(...decideReq(pending!.id, "approve"));
    expect(res2.status).toBe(409);
    const plan2 = await db.dailyPlan.findUnique({
      where: { userId_date: { userId: userA.id, date: approvedDate } },
      include: { items: true },
    });
    expect(plan2!.items.length).toBe(itemCount); // executed exactly once

    const audit = await db.auditLog.findFirst({
      where: { userId: userA.id, action: "agent.action_approved", entityId: pending!.id },
    });
    expect(audit).not.toBeNull();
  });

  it("a foreign/vanished taskId in the payload is dropped, never linked", async () => {
    // Tamper a pending row's payload with a foreign taskId (defense in depth):
    const row = await db.agentAction.create({
      data: {
        userId: userA.id,
        type: "PLAN_SUGGESTION",
        status: "PENDING",
        payloadJson: JSON.stringify([
          { taskId: userB.id, title: "تزریق شناسهٔ بیگانه", plannedMinutes: 30, score: 99, reasons: [] },
          { taskId: taskHigh.id, title: "اقدام واقعی", plannedMinutes: 20, score: 80, reasons: [] },
        ]),
        detail: "payload tampering fixture",
        dedupeKey: `agent-copilot-tamper-${userA.id}-${Date.now()}`,
      },
    });
    await loginAs(userA.id);
    const res = await approvePOST(...decideReq(row.id, "approve"));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.data.droppedTaskIds).toEqual([userB.id]);
    // Honest counting: the foreign item landed (taskId-less), while the real
    // item may have been absorbed as «already planned» if an earlier approve
    // in this suite already planned taskHigh today — the response says which.
    const realItemRow = await db.dailyPlanItem.findFirst({
      where: { plan: { userId: userA.id }, title: "تزریق شناسهٔ بیگانه" },
    });
    expect(realItemRow).not.toBeNull();
    expect(realItemRow?.taskId).toBeNull(); // the foreign taskId is NEVER linked
    const plannedAlready = body.data.duplicatesAbsorbed > 0;
    if (plannedAlready) {
      expect(body.data.itemsAdded).toBe(1);
    } else {
      expect(body.data.itemsAdded).toBe(2);
      // And the real task link survived:
      const real = await db.dailyPlanItem.findFirst({
        where: { plan: { userId: userA.id }, title: "اقدام واقعی" },
      });
      expect(real?.taskId).toBe(taskHigh.id);
    }
  });

  it("the list endpoint carries the real rows and pending count", async () => {
    await loginAs(userA.id);
    const res = await listActionsGET(listReq("/api/agent/actions?status=PENDING"));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.ok).toBe(true);
    expect(Array.isArray(body.data.items)).toBe(true);
    // The tamper fixture was approved in the previous test; whatever remains
    // pending must equal the real count query:
    const realPending = await db.agentAction.count({ where: { userId: userA.id, status: "PENDING" } });
    expect(body.data.pendingCount).toBe(realPending);
  });
});
