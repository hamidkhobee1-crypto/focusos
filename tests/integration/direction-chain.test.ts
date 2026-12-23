/**
 * Integration — hardening/structure wave: the DIRECTION CHAIN on real routes.
 * Vision → Objective → KeyResult → Project → (Milestone → Task → Evidence
 * already existed). Pinned: the whole chain end-to-end over HTTP, strict
 * ownership (another user's ids are 404s, never leaks), the audited KR
 * progress write, and SetNull semantics (deleting the objective never
 * deletes the linked project).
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

import { GET as visionsGET, POST as visionsPOST } from "@/app/api/visions/route";
import { PATCH as visionPATCH, DELETE as visionDELETE } from "@/app/api/visions/[id]/route";
import { POST as objectivesPOST } from "@/app/api/objectives/route";
import { PATCH as objectivePATCH, DELETE as objectiveDELETE } from "@/app/api/objectives/[id]/route";
import { POST as krPOST } from "@/app/api/key-results/route";
import { PATCH as krPATCH, DELETE as krDELETE } from "@/app/api/key-results/[id]/route";
import { PATCH as projectPATCH } from "@/app/api/projects/[id]/route";

let userA: { id: string };
let userB: { id: string };

function req(path: string, method: "GET" | "POST" | "PATCH" | "DELETE", body?: unknown) {
  return new NextRequest(`http://localhost${path}`, {
    method,
    headers: { "content-type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

async function call(
  userId: string,
  path: string,
  method: "GET" | "POST" | "PATCH" | "DELETE",
  body?: unknown,
  id?: string
): Promise<Response> {
  state.token = await signSession(userId, 0);
  const request = req(path, method, body);
  const params = { params: Promise.resolve({ id: id ?? "" }) };
  if (path.startsWith("/api/visions") && id) {
    return method === "DELETE" ? visionDELETE(request, params) : visionPATCH(request, params);
  }
  if (path.startsWith("/api/visions")) {
    return method === "GET" ? visionsGET(request) : visionsPOST(request);
  }
  if (path.startsWith("/api/objectives") && id) {
    return method === "DELETE" ? objectiveDELETE(request, params) : objectivePATCH(request, params);
  }
  if (path.startsWith("/api/objectives")) return objectivesPOST(request);
  if (path.startsWith("/api/key-results") && id) return method === "DELETE" ? krDELETE(request, params) : krPATCH(request, params);
  if (path.startsWith("/api/key-results")) return krPOST(request);
  if (path.startsWith("/api/projects")) return projectPATCH(request, params);
  throw new Error(`unmapped path ${path}`);
}

/** Call a route as a signed-in user and parse the envelope in one step. */
async function json<T>(
  userId: string,
  path: string,
  method: "GET" | "POST" | "PATCH" | "DELETE",
  body?: unknown,
  id?: string
): Promise<{ status: number; data: T; error?: { code: string } }> {
  const res = await call(userId, path, method, body, id);
  const payload = (await res.json()) as { ok: boolean; data?: T; error?: { code: string } };
  return { status: res.status, data: (payload.data ?? (payload as unknown as T)), error: payload.error };
}

beforeAll(async () => {
  const stamp = Date.now();
  userA = await db.user.create({
    data: { email: `dir-${stamp}-a@focusos.local`, name: "Direction A", passwordHash: await hashPassword("Password123") },
  });
  userB = await db.user.create({
    data: { email: `dir-${stamp}-b@focusos.local`, name: "Direction B", passwordHash: await hashPassword("Password123") },
  });
});

describe("the direction chain over HTTP", () => {
  it("creates the chain: vision → objective → key result, all owner-scoped", async () => {
    const visionRes = await json<{ vision: { id: string } }>(userA.id, "/api/visions", "POST", {
      title: "سال آبی",
      statement: "یک کسب‌وکار پایدار در خدمت آموزش",
      horizonYear: 2027,
    });
    expect(visionRes.status).toBe(200);
    const visionId = visionRes.data.vision.id;

    const objRes = await json<{ objective: { id: string } }>(userA.id, "/api/objectives", "POST", {
      visionId,
      title: "رساندن ۱۰۰ کاربر واقعی",
    });
    expect(objRes.status).toBe(200);
    const objectiveId = objRes.data.objective.id;

    const krRes = await json<{ keyResult: { id: string; targetValue: number } }>(userA.id, "/api/key-results", "POST", {
      objectiveId,
      title: "کاربر فعال ماهانه",
      unit: "کاربر",
      baselineValue: 0,
      targetValue: 100,
    });
    expect(krRes.status).toBe(200);
    expect(krRes.data.keyResult.targetValue).toBe(100);
    const krId = krRes.data.keyResult.id;

    // The tree read returns the whole chain in one call.
    const treeRes = await json<{ visions: Array<{ id: string; objectives: Array<{ id: string; keyResults: Array<{ id: string }> }> }> }>(
      userA.id,
      "/api/visions",
      "GET"
    );
    const own = treeRes.data.visions.find((v) => v.id === visionId)!;
    expect(own.objectives[0]!.id).toBe(objectiveId);
    expect(own.objectives[0]!.keyResults[0]!.id).toBe(krId);

    // Ownership: user B gets honest 404s on every id of user A.
    expect((await json(userB.id, "/api/objectives", "POST", { visionId, title: "x" })).status).toBe(404);
    expect((await json(userB.id, "/api/key-results", "POST", { objectiveId, title: "x" })).status).toBe(404);
    expect((await json(userB.id, `/api/visions/${visionId}`, "PATCH", { title: "hack" }, visionId)).status).toBe(404);
    expect((await json(userB.id, `/api/key-results/${krId}`, "DELETE", undefined, krId)).status).toBe(404);
  });

  it("links a project to an objective — and refuses another user's objective", async () => {
    const project = await db.project.create({
      data: { userId: userA.id, title: "پروژهٔ چشم‌انداز", role: "MAIN" },
    });
    const visionA = await json<{ vision: { id: string } }>(userA.id, "/api/visions", "POST", { title: "چشم‌انداز پیوند" });
    const objectiveA = await json<{ objective: { id: string } }>(userA.id, "/api/objectives", "POST", {
      visionId: visionA.data.vision.id,
      title: "هدف پیوند",
    });
    const visionB = await json<{ vision: { id: string } }>(userB.id, "/api/visions", "POST", { title: "چشم‌انداز بی" });
    const objectiveB = await json<{ objective: { id: string } }>(userB.id, "/api/objectives", "POST", {
      visionId: visionB.data.vision.id,
      title: "هدف بی",
    });

    // User B's objective is NOT linkable to user A's project — honest 404.
    const refused = await json(userA.id, `/api/projects/${project.id}`, "PATCH", { objectiveId: objectiveB.data.objective.id }, project.id);
    expect(refused.status).toBe(404);

    // The legitimate link lands.
    const linkRes = await json(userA.id, `/api/projects/${project.id}`, "PATCH", { objectiveId: objectiveA.data.objective.id }, project.id);
    expect(linkRes.status).toBe(200);
    const row = await db.project.findUniqueOrThrow({ where: { id: project.id } });
    expect(row.objectiveId).toBe(objectiveA.data.objective.id);

    // Deleting the objective SetNulls the link — the project SURVIVES.
    const delRes = await json(userA.id, `/api/objectives/${objectiveA.data.objective.id}`, "DELETE", undefined, objectiveA.data.objective.id);
    expect(delRes.status).toBe(200);
    const survived = await db.project.findUniqueOrThrow({ where: { id: project.id } });
    expect(survived.objectiveId).toBeNull();

    // Unlink via explicit null also works.
    const v2 = await json<{ vision: { id: string } }>(userA.id, "/api/visions", "POST", { title: "چشم‌انداز دو" });
    const o2 = await json<{ objective: { id: string } }>(userA.id, "/api/objectives", "POST", {
      visionId: v2.data.vision.id,
      title: "هدف دو",
    });
    await json(userA.id, `/api/projects/${project.id}`, "PATCH", { objectiveId: o2.data.objective.id }, project.id);
    await json(userA.id, `/api/projects/${project.id}`, "PATCH", { objectiveId: null }, project.id);
    expect((await db.project.findUniqueOrThrow({ where: { id: project.id } })).objectiveId).toBeNull();
  });

  it("KR progress is an audited NUMBER update — previous value travels with it", async () => {
    const vision = await json<{ vision: { id: string } }>(userA.id, "/api/visions", "POST", { title: "چشم‌انداز پیشرفت" });
    const objective = await json<{ objective: { id: string } }>(userA.id, "/api/objectives", "POST", {
      visionId: vision.data.vision.id,
      title: "هدف پیشرفت",
    });
    const kr = await json<{ keyResult: { id: string } }>(userA.id, "/api/key-results", "POST", {
      objectiveId: objective.data.objective.id,
      title: "درآمد ماهانه",
      unit: "تومان",
      targetValue: 50_000_000,
    });

    const res = await json<{ keyResult: { currentValue: number } }>(
      userA.id,
      `/api/key-results/${kr.data.keyResult.id}`,
      "PATCH",
      { currentValue: 12_500_000 },
      kr.data.keyResult.id
    );
    expect(res.status).toBe(200);
    expect(res.data.keyResult.currentValue).toBe(12_500_000);

    const audit = await db.auditLog.findFirstOrThrow({
      where: { userId: userA.id, action: "key_result.updated", entityId: kr.data.keyResult.id },
      orderBy: { createdAt: "desc" },
    });
    const meta = JSON.parse(audit.meta) as { currentValue: number; previousCurrentValue: number };
    expect(meta.currentValue).toBe(12_500_000);
    expect(meta.previousCurrentValue).toBe(0);
  });

  it("deleting a vision cascades objectives+KRs but leaves linked projects alive (SetNull)", async () => {
    const vision = await json<{ vision: { id: string } }>(userA.id, "/api/visions", "POST", { title: "چشم‌انداز حذف" });
    const objective = await json<{ objective: { id: string } }>(userA.id, "/api/objectives", "POST", {
      visionId: vision.data.vision.id,
      title: "هدف حذف",
    });
    const project = await db.project.create({
      data: { userId: userA.id, title: "پروژهٔ زنده", objectiveId: objective.data.objective.id },
    });
    const delRes = await json(userA.id, `/api/visions/${vision.data.vision.id}`, "DELETE", undefined, vision.data.vision.id);
    expect(delRes.status).toBe(200);
    expect(await db.objective.count({ where: { visionId: vision.data.vision.id } })).toBe(0);
    const alive = await db.project.findUniqueOrThrow({ where: { id: project.id } });
    expect(alive.objectiveId).toBeNull();
    expect(alive.title).toBe("پروژهٔ زنده");
  });
});
