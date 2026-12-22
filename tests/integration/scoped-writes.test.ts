/**
 * Integration — user-scoped writes on the [id] routes (hardening wave
 * 0.27.0). The ownership check used to live ONLY in a preceding findFirst;
 * the write itself was addressed by bare id. The write now carries BOTH id
 * and userId (updateMany/deleteMany), so even a check-then-act window or a
 * lost race can never mutate another user's row. Pinned through the REAL
 * route handlers: a foreign id answers the same honest 404 as before and —
 * the part the old shape could not promise — the foreign row is verifiably
 * untouched afterwards.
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

import { PATCH as financePATCH, DELETE as financeDELETE } from "@/app/api/finance/[id]/route";
import { PATCH as oppPATCH, DELETE as oppDELETE } from "@/app/api/opportunities/[id]/route";
import { PATCH as notifPATCH, DELETE as notifDELETE } from "@/app/api/notifications/[id]/route";

const stamp = Date.now();
let owner: { id: string };
let attacker: { id: string };
let finId: string;
let oppId: string;
let notifId: string;

function req(method: "PATCH" | "DELETE", url: string, body?: unknown): NextRequest {
  return new NextRequest(url, {
    method,
    headers: { "content-type": "application/json" },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
}

async function call(
  handler: (req: NextRequest, ctx?: { params: Promise<Record<string, string>> }) => Promise<Response>,
  id: string,
  method: "PATCH" | "DELETE",
  body?: unknown
): Promise<Response> {
  return handler(req(method, `http://localhost/api/x/${id}`, body), {
    params: Promise.resolve({ id }),
  });
}

beforeAll(async () => {
  owner = await db.user.create({
    data: {
      email: `scoped-owner-${stamp}@focusos.local`,
      name: "Scoped Owner",
      passwordHash: "x",
    },
  });
  attacker = await db.user.create({
    data: {
      email: `scoped-attacker-${stamp}@focusos.local`,
      name: "Scoped Attacker",
      passwordHash: "x",
    },
  });
  const fin = await db.financialTransaction.create({
    data: {
      userId: owner.id,
      type: "INCOME",
      status: "COMPLETED",
      kind: "ACTUAL",
      amount: 1_500_000,
      description: "تراکنش مالک",
      occurredAt: new Date(),
    },
  });
  finId = fin.id;
  const opp = await db.opportunity.create({
    data: { userId: owner.id, title: "فرصت مالک", description: "دست‌نخورده باید بماند" },
  });
  oppId = opp.id;
  const notif = await db.notification.create({
    data: { userId: owner.id, type: "SYSTEM", title: "نوتیفیکیشن مالک", body: "بدنه" },
  });
  notifId = notif.id;
});

describe("foreign [id] writes are 404 AND leave the row byte-identical", () => {
  it("finance PATCH/DELETE from a foreign session: 404, no mutation, no deletion", async () => {
    state.token = await signSession(attacker.id, 0);
    const patchRes = await call(financePATCH, finId, "PATCH", { amount: 1, description: "هک" });
    expect(patchRes.status).toBe(404);
    const deleteRes = await call(financeDELETE, finId, "DELETE");
    expect(deleteRes.status).toBe(404);
    const row = await db.financialTransaction.findUniqueOrThrow({ where: { id: finId } });
    expect(row.amount).toBe(1_500_000);
    expect(row.description).toBe("تراکنش مالک");
    expect(row.userId).toBe(owner.id);
  });

  it("opportunity PATCH/DELETE from a foreign session: 404, no mutation, no deletion", async () => {
    state.token = await signSession(attacker.id, 0);
    expect((await call(oppPATCH, oppId, "PATCH", { title: "هک" })).status).toBe(404);
    expect((await call(oppDELETE, oppId, "DELETE")).status).toBe(404);
    const row = await db.opportunity.findUniqueOrThrow({ where: { id: oppId } });
    expect(row.title).toBe("فرصت مالک");
    expect(row.userId).toBe(owner.id);
  });

  it("notification PATCH/DELETE from a foreign session: 404, no read-flag flip, no deletion", async () => {
    state.token = await signSession(attacker.id, 0);
    expect((await call(notifPATCH, notifId, "PATCH")).status).toBe(404);
    expect((await call(notifDELETE, notifId, "DELETE")).status).toBe(404);
    const row = await db.notification.findUniqueOrThrow({ where: { id: notifId } });
    expect(row.readAt).toBeNull();
    expect(row.userId).toBe(owner.id);
  });

  it("the OWNER still mutates and deletes their own rows (positive control)", async () => {
    state.token = await signSession(owner.id, 0);
    const patchRes = await call(notifPATCH, notifId, "PATCH");
    expect(patchRes.status).toBe(200);
    const body = (await patchRes.json()) as { ok: boolean; data: { notification: { readAt: string | null } } };
    expect(body.ok).toBe(true);
    expect(body.data.notification.readAt).not.toBeNull();

    const finPatch = await call(financePATCH, finId, "PATCH", { description: "تسویهٔ مالک" });
    expect(finPatch.status).toBe(200);
    const finBody = (await finPatch.json()) as { ok: boolean; data: { transaction: { description: string } } };
    expect(finBody.data.transaction.description).toBe("تسویهٔ مالک");

    const finDelete = await call(financeDELETE, finId, "DELETE");
    expect(finDelete.status).toBe(200);
    expect((await db.financialTransaction.findUnique({ where: { id: finId } }))).toBeNull();
  });
});
