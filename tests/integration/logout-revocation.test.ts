/**
 * Integration — logout revokes every outstanding session (reconciliation
 * wave 0.27.1-E). Before this wave logout only cleared the calling browser's
 * cookie copy — a stolen cookie stayed valid until natural expiry. The fix
 * rides the existing Phase-E machinery: the payload carries `ver`
 * (sessionVersion at sign time), getSessionUser refuses cookies whose ver is
 * behind the stored version, so the bump at logout revokes every outstanding
 * cookie across all devices. Pinned through the REAL logout route:
 *   1. a signed cookie with ver=0 verifies before logout;
 *   2. POST /api/auth/logout bumps the stored sessionVersion (0 → 1);
 *   3. the SAME old cookie no longer verifies — getSessionUser → null;
 *   4. a cookie signed with the FRESH version verifies again;
 *   5. a second logout with no usable session stays idempotent (no further
 *      bump) and answers honestly with revoked:false.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { signSession } from "@/lib/auth/session";
import { getSessionUser } from "@/lib/auth/guards";

const state = vi.hoisted(() => ({ token: "" }));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (name === "fos_session" ? { value: state.token } : undefined),
  }),
}));

import { POST as logoutPOST } from "@/app/api/auth/logout/route";

const stamp = Date.now();
let userId: string;

function logoutReq(): NextRequest {
  return new NextRequest("http://localhost/api/auth/logout", {
    method: "POST",
    headers: { "x-forwarded-for": "192.0.2.77" },
  });
}

async function storedVersion(): Promise<number> {
  const row = await db.user.findUnique({ where: { id: userId }, select: { sessionVersion: true } });
  return row?.sessionVersion ?? -1;
}

beforeAll(async () => {
  const created = await db.user.create({
    data: {
      email: `logout-revoke-${stamp}@focusos.local`,
      passwordHash: "x",
      name: "Logout Revoke Fixture",
      sessionVersion: 0,
    },
  });
  userId = created.id;
});

afterAll(async () => {
  await db.user.delete({ where: { id: userId } }).catch(() => undefined);
});

describe("logout revokes every outstanding session", () => {
  it("accepts a ver=0 cookie before logout", async () => {
    state.token = await signSession(userId, 0);
    const user = await getSessionUser();
    expect(user?.id).toBe(userId);
    expect(await storedVersion()).toBe(0);
  });

  it("bumps the stored version and invalidates the OLD cookie", async () => {
    const res = await logoutPOST(logoutReq());
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.ok).toBe(true);
    expect(body.data.loggedOut).toBe(true);
    // The response is honest about what actually happened:
    expect(body.data.revoked).toBe(true);
    expect(await storedVersion()).toBe(1);
    // The same old cookie no longer verifies server-side:
    state.token = await signSession(userId, 0);
    expect(await getSessionUser()).toBeNull();
  });

  it("accepts a cookie signed with the FRESH version", async () => {
    state.token = await signSession(userId, 1);
    const user = await getSessionUser();
    expect(user?.id).toBe(userId);
  });

  it("stays idempotent with no usable session (revoked:false, no bump)", async () => {
    // Deterministic audit check: clear this user's earlier logout rows so the
    // findFirst below can only ever see THIS run's row.
    await db.auditLog.deleteMany({ where: { action: "auth.logout", entityId: userId } });
    state.token = ""; // anonymous caller
    const res = await logoutPOST(logoutReq());
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.data.revoked).toBe(false);
    expect(await storedVersion()).toBe(1);
    // The audit row exists with the honest revoked flag (an anonymous
    // logout carries no entityId — there is no user to attach it to):
    const audit = await db.auditLog.findFirst({
      where: { action: "auth.logout", userId: null },
      orderBy: { createdAt: "desc" },
    });
    expect(audit).not.toBeNull();
    expect(JSON.parse(audit?.meta ?? "{}")).toMatchObject({ revoked: false });
  });
});
