/**
 * Integration — HTTP-layer guardrails for the agent emergency kill-switch
 * trio (POST /api/agent/kill | mode | rearm). The SERVICE semantics are
 * already pinned in agent-api.test.ts (fuse, honest default reason, 409,
 * isolation); this file pins the contract exactly as the client sees it on
 * the wire: auth refusal without a session, the stable envelope codes
 * (400 VALIDATION_ERROR / 409 AGENT_KILLED), the fuse lifecycle end-to-end
 * through the real routes, and cross-user isolation at the HTTP boundary.
 * The kill switch is the product's emergency stop — its HTTP wrapper earns
 * the same rigor as its engine.
 */
import { beforeAll, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { hashPassword } from "@/lib/auth/password";
import { signSession } from "@/lib/auth/session";

const state = vi.hoisted(() => ({ token: "" }));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (name === "fos_session" ? { value: state.token } : undefined),
  }),
}));

import { POST as killPOST } from "@/app/api/agent/kill/route";
import { POST as modePOST } from "@/app/api/agent/mode/route";
import { POST as rearmPOST } from "@/app/api/agent/rearm/route";

let A: { id: string };
let B: { id: string };

const KILL_DEFAULT = "قطع اضطراری توسط کاربر";

type Door = {
  handler: (req: NextRequest) => Promise<Response>;
  path: "kill" | "mode" | "rearm";
  body: unknown;
};

const doors: Door[] = [
  { handler: killPOST, path: "kill", body: {} },
  { handler: modePOST, path: "mode", body: { mode: "ADVISOR" } },
  { handler: rearmPOST, path: "rearm", body: { mode: "ADVISOR" } },
];

async function makeUser(name: string) {
  const stamp = Date.now();
  return db.user.create({
    data: {
      email: `guard-${stamp}-${Math.floor(Math.random() * 1e6)}-${name}@focusos.local`,
      name: `Guardrail ${name}`,
      passwordHash: await hashPassword(`guard-pass-${stamp}a1-${name}`),
      settings: { create: { agentMode: "ADVISOR" } },
    },
  });
}

function post(path: Door["path"], body: unknown) {
  return new NextRequest(`http://localhost/api/agent/${path}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

async function callAs(
  userId: string,
  door: Pick<Door, "handler" | "path" | "body">
): Promise<Response> {
  state.token = await signSession(userId, 0);
  return door.handler(post(door.path, door.body));
}

beforeAll(async () => {
  A = await makeUser("A");
  B = await makeUser("B");
});

describe("agent guardrails — کلید قطع اضطراری از پنجرهٔ واقعی کلاینت", () => {
  it("without a valid session every door answers 401 UNAUTHORIZED", async () => {
    state.token = "not-a-valid-session";
    for (const door of doors) {
      const res = await door.handler(post(door.path, door.body));
      expect(res.status).toBe(401);
      const body = (await res.json()) as { ok: boolean; error: { code: string } };
      expect(body.ok).toBe(false);
      expect(body.error.code).toBe("UNAUTHORIZED");
    }
  });

  it("kill through HTTP: fuse blown, previous mode preserved, honest default reason surfaced", async () => {
    const res = await callAs(A.id, doors[0]);
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      ok: boolean;
      data: { killed: boolean; reason: string; previous: string };
    };
    expect(body.ok).toBe(true);
    expect(body.data.killed).toBe(true);
    expect(body.data.previous).toBe("ADVISOR");
    // Empty kill body → the honest default reason, never a blank fuse.
    expect(body.data.reason).toBe(KILL_DEFAULT);
    const row = await db.userSettings.findUniqueOrThrow({ where: { userId: A.id } });
    expect(row.agentMode).toBe("OFF");
    expect(row.agentKilledAt).not.toBeNull();
    expect(row.agentPreviousMode).toBe("ADVISOR");
  });

  it("while the fuse is blown the mode door answers 409 AGENT_KILLED — re-arm is the only path", async () => {
    const res = await callAs(A.id, { handler: modePOST, path: "mode", body: { mode: "COPILOT" } });
    expect(res.status).toBe(409);
    const body = (await res.json()) as { ok: boolean; error: { code: string } };
    expect(body.ok).toBe(false);
    expect(body.error.code).toBe("AGENT_KILLED");
  });

  it("an unknown mode is 400 VALIDATION_ERROR — never a silent fallback", async () => {
    const res = await callAs(A.id, { handler: modePOST, path: "mode", body: { mode: "GOD" } });
    expect(res.status).toBe(400);
    const body = (await res.json()) as { ok: boolean; error: { code: string } };
    expect(body.ok).toBe(false);
    expect(body.error.code).toBe("VALIDATION_ERROR");
  });

  it("re-arm through HTTP clears the fuse and sets the requested mode atomically", async () => {
    const res = await callAs(A.id, doors[2]);
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      ok: boolean;
      data: { mode: string; clearedReason: string };
    };
    expect(body.ok).toBe(true);
    expect(body.data.mode).toBe("ADVISOR");
    // The cleared reason is echoed so the user sees what interrupted the agent.
    expect(body.data.clearedReason).toBe(KILL_DEFAULT);
    const row = await db.userSettings.findUniqueOrThrow({ where: { userId: A.id } });
    expect(row.agentKilledAt).toBeNull();
    expect(row.agentKillReason).toBe("");
  });

  it("after re-arm the mode ladder really works again over HTTP", async () => {
    const res = await callAs(A.id, { handler: modePOST, path: "mode", body: { mode: "OFF" } });
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      ok: boolean;
      data: { mode: string; previous: string };
    };
    expect(body.data.mode).toBe("OFF");
    expect(body.data.previous).toBe("ADVISOR");
  });

  it("isolation at the HTTP boundary: user A's fuse never touches user B's agent", async () => {
    await callAs(A.id, { handler: killPOST, path: "kill", body: { reason: "تست ایزولاسیون" } });
    const res = await callAs(B.id, { handler: modePOST, path: "mode", body: { mode: "COPILOT" } });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean; data: { mode: string } };
    expect(body.data.mode).toBe("COPILOT");
    const rowB = await db.userSettings.findUniqueOrThrow({ where: { userId: B.id } });
    expect(rowB.agentKilledAt).toBeNull();
    const rowA = await db.userSettings.findUniqueOrThrow({ where: { userId: A.id } });
    expect(rowA.agentKilledAt).not.toBeNull();
    expect(rowA.agentKillReason).toBe("تست ایزولاسیون");
  });
});
