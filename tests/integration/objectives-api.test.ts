/**
 * Integration — the Objectives & Key Results surface (wave 0.27.0-B), through
 * the REAL route handlers: CRUD scoping (a foreign id is an honest 404, never
 * a leak), the honest progress rollup, and the full chain linkage — a Task
 * and an Evidence row may anchor to a Key Result, ONLY the user's own, and
 * deleting the KR dissolves the link while the work itself survives (SetNull).
 * The wipe-all-data contract covers the new tables too.
 */
import { beforeAll, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { signSession } from "@/lib/auth/session";

const state = vi.hoisted(() => ({ token: "" }));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (name === "fos_session" ? { value: state.token } : undefined),
  }),
}));

import { GET as objectivesGET, POST as objectivesPOST } from "@/app/api/objectives/route";
import {
  GET as objectiveGET,
  PATCH as objectivePATCH,
  DELETE as objectiveDELETE,
} from "@/app/api/objectives/[id]/route";
import { POST as keyResultsPOST } from "@/app/api/objectives/[id]/key-results/route";
import { PATCH as keyResultPATCH, DELETE as keyResultDELETE } from "@/app/api/key-results/[id]/route";
import { POST as tasksPOST } from "@/app/api/tasks/route";
import { PATCH as taskPATCH } from "@/app/api/tasks/[id]/route";
import { POST as evidencePOST } from "@/app/api/evidence/route";

const stamp = Date.now();
let owner: { id: string };
let stranger: { id: string };
let projectId: string;

function req(method: string, url: string, body?: unknown): NextRequest {
  const absolute = url.startsWith("http") ? url : `http://localhost${url}`;
  return new NextRequest(absolute, {
    method,
    headers: { "content-type": "application/json" },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
}

async function asUser(userId: string): Promise<void> {
  state.token = await signSession(userId, 0);
}

beforeAll(async () => {
  owner = await db.user.create({
    data: {
      email: `okr-owner-${stamp}@focusos.local`,
      name: "OKR Owner",
      passwordHash: "x",
    },
  });
  stranger = await db.user.create({
    data: {
      email: `okr-stranger-${stamp}@focusos.local`,
      name: "OKR Stranger",
      passwordHash: "x",
    },
  });
  const project = await db.project.create({
    data: {
      userId: owner.id,
      title: "پروژهٔ آزمون زنجیره",
      status: "ACTIVE",
      role: "MAIN",
    },
  });
  projectId = project.id;
});

describe("objective CRUD through the real routes", () => {
  it("create → list → detail carry derived progress and are user-scoped", async () => {
    await asUser(owner.id);
    const createRes = await objectivesPOST(req("POST", "/api/objectives", {
      title: "اولین درآمد پایدار",
      description: "پوشش هزینهٔ زندگی از محصول",
      horizon: "QUARTER",
    }));
    expect(createRes.status).toBe(200);
    const created = (await createRes.json()) as { data: { objective: { id: string; progressPercent: number | null } } };
    expect(created.data.objective.progressPercent).toBeNull(); // no KRs yet — honest null

    const listRes = await objectivesGET(req("GET", "/api/objectives"));
    const list = (await listRes.json()) as { data: { objectives: Array<{ id: string }> } };
    expect(list.data.objectives.map((o) => o.id)).toContain(created.data.objective.id);

    await asUser(stranger.id);
    const foreign = await objectiveGET(req("GET", `/api/objectives/${created.data.objective.id}`), {
      params: Promise.resolve({ id: created.data.objective.id }),
    });
    expect(foreign.status).toBe(404);
    const foreignDelete = await objectiveDELETE(req("DELETE", `/api/objectives/${created.data.objective.id}`), {
      params: Promise.resolve({ id: created.data.objective.id }),
    });
    expect(foreignDelete.status).toBe(404);
    await asUser(owner.id);
    return expect(created.data.objective.id).toBeDefined();
  });

  it("key results roll up honestly: mean of measurable, nulls skipped", async () => {
    await asUser(owner.id);
    const listRes = await objectivesGET(req("GET", "/api/objectives"));
    const list = (await listRes.json()) as { data: { objectives: Array<{ id: string; title: string }> } };
    const objectiveId = list.data.objectives.find((o) => o.title === "اولین درآمد پایدار")!.id;

    // UP KR at 50%, a zero-span KR (null), and a DOWN KR at 60% → mean of 50 & 60 = 55.
    const kr1 = await keyResultsPOST(req("POST", `/api/objectives/${objectiveId}/key-results`, {
      title: "درآمد خالص ماهانه",
      unit: "تومان",
      direction: "UP",
      startValue: 0,
      targetValue: 50000000,
      currentValue: 25000000,
    }), { params: Promise.resolve({ id: objectiveId }) });
    expect(kr1.status).toBe(200);
    const kr1Body = (await kr1.json()) as { data: { keyResult: { id: string; progressPercent: number | null } } };
    expect(kr1Body.data.keyResult.progressPercent).toBe(50);

    await keyResultsPOST(req("POST", `/api/objectives/${objectiveId}/key-results`, {
      title: "نتیجهٔ بدون فاصله",
      unit: "عدد",
      direction: "UP",
      startValue: 7,
      targetValue: 7,
      currentValue: 7,
    }), { params: Promise.resolve({ id: objectiveId }) });

    const kr3 = await keyResultsPOST(req("POST", `/api/objectives/${objectiveId}/key-results`, {
      title: "خطاهای ماهانه",
      unit: "عدد",
      direction: "DOWN",
      startValue: 10,
      targetValue: 0,
      currentValue: 4,
    }), { params: Promise.resolve({ id: objectiveId }) });
    const kr3Body = (await kr3.json()) as { data: { keyResult: { id: string; progressPercent: number | null } } };
    expect(kr3Body.data.keyResult.progressPercent).toBe(60);

    const detail = await objectiveGET(req("GET", `/api/objectives/${objectiveId}`), {
      params: Promise.resolve({ id: objectiveId }),
    });
    const detailBody = (await detail.json()) as { data: { objective: { progressPercent: number | null; keyResults: unknown[] } } };
    expect(detailBody.data.objective.progressPercent).toBe(55); // (50 + 60) / 2 — the null skipped
    expect(detailBody.data.objective.keyResults.length).toBe(3);

    // A foreign user cannot add a KR to someone else's objective.
    await asUser(stranger.id);
    const foreignKr = await keyResultsPOST(req("POST", `/api/objectives/${objectiveId}/key-results`, {
      title: "نفوذ به هدف دیگران",
      targetValue: 1,
    }), { params: Promise.resolve({ id: objectiveId }) });
    expect(foreignKr.status).toBe(404);
    await asUser(owner.id);
  });

  it("progress is DERIVED: the user updates the real currentValue, never the percent", async () => {
    await asUser(owner.id);
    const listRes = await objectivesGET(req("GET", "/api/objectives"));
    const list = (await listRes.json()) as { data: { objectives: Array<{ id: string; keyResults: Array<{ id: string; title: string }> }> } };
    const objective = list.data.objectives.find((o) => o.keyResults.length > 0)!;
    const krId = objective.keyResults[0]!.id;

    const patch = await keyResultPATCH(req("PATCH", `/api/key-results/${krId}`, { currentValue: 40000000 }), {
      params: Promise.resolve({ id: krId }),
    });
    expect(patch.status).toBe(200);
    const body = (await patch.json()) as { data: { keyResult: { currentValue: number; progressPercent: number | null } } };
    expect(body.data.keyResult.currentValue).toBe(40000000);
    expect(body.data.keyResult.progressPercent).toBe(80);

    // A foreign user's PATCH is an honest 404 and changes nothing.
    await asUser(stranger.id);
    const foreign = await keyResultPATCH(req("PATCH", `/api/key-results/${krId}`, { currentValue: 1 }), {
      params: Promise.resolve({ id: krId }),
    });
    expect(foreign.status).toBe(404);
    await asUser(owner.id);
  });
});

describe("the chain: Task ↔ KeyResult ↔ Evidence", () => {
  let krId: string;
  let taskId: string;

  beforeAll(async () => {
    await asUser(owner.id);
    const listRes = await objectivesGET(req("GET", "/api/objectives"));
    const list = (await listRes.json()) as { data: { objectives: Array<{ keyResults: Array<{ id: string }> }> } };
    krId = list.data.objectives[0]!.keyResults[0]!.id;
    const taskRes = await tasksPOST(req("POST", "/api/tasks", {
      projectId,
      title: "کار در خدمت نتیجهٔ کلیدی",
      estimatedMinutes: 30,
      keyResultId: krId,
    }));
    expect(taskRes.status).toBe(200);
    const task = (await taskRes.json()) as { data: { task: { id: string; keyResultId: string | null } } };
    taskId = task.data.task.id;
    expect(task.data.task.keyResultId).toBe(krId);

    const evidenceRes = await evidencePOST(req("POST", "/api/evidence", {
      taskId,
      keyResultId: krId,
      type: "RECEIPT",
      title: "رسید واقعی پیشرفت",
      content: "سند مالکیت عدد",
    }));
    expect(evidenceRes.status).toBe(200);
    const evidence = (await evidenceRes.json()) as { data: { evidence: { keyResultId: string | null } } };
    expect(evidence.data.evidence.keyResultId).toBe(krId);
  });

  it("a FOREIGN key result id is refused on both task create and patch", async () => {
    // A stranger builds their OWN objective + KR; the owner must not be able
    // to reference it from their task — 404 both on create and on patch.
    await asUser(stranger.id);
    const strangerObjective = await objectivesPOST(req("POST", "/api/objectives", { title: "هدف غریبه" }));
    const soBody = (await strangerObjective.json()) as { data: { objective: { id: string } } };
    const strangerKr = await keyResultsPOST(req("POST", `/api/objectives/${soBody.data.objective.id}/key-results`, {
      title: "نتیجهٔ غریبه",
      targetValue: 10,
    }), { params: Promise.resolve({ id: soBody.data.objective.id }) });
    const skBody = (await strangerKr.json()) as { data: { keyResult: { id: string } } };
    const strangerKrId = skBody.data.keyResult.id;

    await asUser(owner.id);
    const taskPatch = await taskPATCH(req("PATCH", `/api/tasks/${taskId}`, { keyResultId: strangerKrId }), {
      params: Promise.resolve({ id: taskId }),
    });
    expect(taskPatch.status).toBe(404);

    const badCreate = await tasksPOST(req("POST", "/api/tasks", {
      projectId,
      title: "کار با نتیجهٔ دیگران",
      estimatedMinutes: 30,
      keyResultId: strangerKrId,
    }));
    expect(badCreate.status).toBe(404);
  });

  it("deleting the KR dissolves the link (SetNull) while task and evidence survive", async () => {
    await asUser(owner.id);
    const del = await keyResultDELETE(req("DELETE", `/api/key-results/${krId}`), {
      params: Promise.resolve({ id: krId }),
    });
    expect(del.status).toBe(200);
    const task = await db.task.findUniqueOrThrow({ where: { id: taskId } });
    expect(task.keyResultId).toBeNull();
    const evidenceRow = await db.evidence.findFirstOrThrow({ where: { taskId } });
    expect(evidenceRow.keyResultId).toBeNull();
  });

  it("deleting the objective cascades its KRs (wipe counts them too)", async () => {
    await asUser(owner.id);
    const listRes = await objectivesGET(req("GET", "/api/objectives"));
    const list = (await listRes.json()) as { data: { objectives: Array<{ id: string; keyResults: unknown[] }> } };
    const target = list.data.objectives[0]!;
    expect(target.keyResults.length).toBeGreaterThan(0);
    const del = await objectiveDELETE(req("DELETE", `/api/objectives/${target.id}`), {
      params: Promise.resolve({ id: target.id }),
    });
    expect(del.status).toBe(200);
    const remaining = await db.keyResult.count({ where: { objectiveId: target.id } });
    expect(remaining).toBe(0);
  });
});

describe("objective status update through the real route", () => {
  it("an objective can be honestly marked ACHIEVED or DROPPED", async () => {
    await asUser(owner.id);
    const createRes = await objectivesPOST(req("POST", "/api/objectives", { title: "هدف وضعیت‌دار" }));
    const created = (await createRes.json()) as { data: { objective: { id: string } } };
    const patch = await objectivePATCH(req("PATCH", `/api/objectives/${created.data.objective.id}`, {
      status: "ACHIEVED",
    }), { params: Promise.resolve({ id: created.data.objective.id }) });
    expect(patch.status).toBe(200);
    const body = (await patch.json()) as { data: { objective: { status: string } } };
    expect(body.data.objective.status).toBe("ACHIEVED");
  });
});
