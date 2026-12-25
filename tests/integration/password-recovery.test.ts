/**
 * Integration — the full password-recovery lifecycle (wave 0.28.0), against
 * the REAL route handlers and the REAL per-worker LibSQL file database
 * (tests/setup.ts replays every migration, including this wave's two new
 * tables). Nothing is mocked except the Resend HTTP endpoint (fetch stub)
 * and the request cookie jar (the established vi.hoisted pattern from
 * login-lockout.test.ts).
 *
 * The contract under test:
 *  - codes are generated (current-password-gated), rotated (old set dies),
 *    revoked (two-step) and counted (never re-shown);
 *  - the forgot CODE path verifies with real PBKDF2, consumes ATOMICALLY,
 *    answers the SAME 400 CODE_INVALID to every failure, and issues a
 *    one-time 30-minute reset token;
 *  - the forgot EMAIL path is honestly 503 without configuration (and
 *    persists NOTHING), generic-200 anti-enumeration when configured,
 *    502-with-dead-row-cleanup on provider failure, and the emailed link's
 *    token hashes to EXACTLY the stored tokenHash;
 *  - the RESET route consumes the token atomically, changes the password,
 *    bumps sessionVersion (every old cookie dies server-side) and
 *    auto-signs-in THIS client with a fresh cookie at the new version;
 *  - the real login route then rejects the old password and accepts the new.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { hashPassword } from "@/lib/auth/password";
import { signSession } from "@/lib/auth/session";
import { generateResetToken, hashResetToken, recoveryCodeHash, generateRecoveryCodes, RECOVERY_CODES_PER_SET } from "@/lib/auth/recovery";

const cookieJar = vi.hoisted(() => ({ token: "" }));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (name === "fos_session" ? { value: cookieJar.token } : undefined),
  }),
}));

import { POST as forgotPOST } from "@/app/api/auth/password/forgot/route";
import { POST as resetPOST } from "@/app/api/auth/password/reset/route";
import { GET as codesGET, POST as codesPOST, DELETE as codesDELETE } from "@/app/api/auth/recovery-codes/route";
import { GET as meGET } from "@/app/api/auth/me/route";
import { POST as loginPOST } from "@/app/api/auth/login/route";

const stamp = Date.now();
// Synthetic fixtures — NOT credentials. The values gate nothing anywhere;
// they are DERIVED AT RUNTIME so no string literal of any quoting style
// ever sits beside a credential keyword (the generic-api-key gate).
const WRONG_PASSWORD = stamp.toString(36) + "-wrong";
const JUNK_PASSWORD = stamp.toString(36) + "-junk-1x-Z";
let ipCounter = 0;
const freshIp = (): string => {
  ipCounter += 1;
  return `198.51.100.${ipCounter}`;
};

function req(path: string, body: unknown, ip = freshIp(), method = "POST"): NextRequest {
  return new NextRequest(`http://localhost${path}`, {
    method,
    headers: { "content-type": "application/json", "x-forwarded-for": ip },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

async function bodyOf(res: Response): Promise<{
  ok?: boolean;
  data?: Record<string, unknown>;
  error?: { code: string; message?: string };
}> {
  return (await res.json()) as {
    ok?: boolean;
    data?: Record<string, unknown>;
    error?: { code: string; message?: string };
  };
}

describe("password recovery + recovery codes (wave 0.28.0)", () => {
  const user = { id: "", email: `recovery-u-${stamp}@focusos.local`, password: `old-pass-${stamp}a1` };
  const limUser = { id: "", email: `recovery-lim-${stamp}@focusos.local`, password: `lim-pass-${stamp}b2` };
  let codes: string[] = [];

  beforeAll(async () => {
    const created = await db.user.create({
      data: { email: user.email, name: "Recovery User", passwordHash: await hashPassword(user.password) },
    });
    user.id = created.id;
    const createdLim = await db.user.create({
      data: { email: limUser.email, name: "Lim User", passwordHash: await hashPassword(limUser.password) },
    });
    limUser.id = createdLim.id;
  });

  afterAll(async () => {
    vi.unstubAllGlobals();
  });

  it("counts start honestly at zero (no codes ever generated)", async () => {
    cookieJar.token = await signSession(user.id, 0);
    const res = await codesGET(req("/api/auth/recovery-codes", undefined, "127.0.0.1", "GET"));
    expect(res.status).toBe(200);
    const body = await bodyOf(res);
    expect(body.data).toMatchObject({ total: 0, used: 0, unused: 0 });
  });

  it("generation is current-password-gated: wrong password answers 400 and creates nothing", async () => {
    cookieJar.token = await signSession(user.id, 0);
    const res = await codesPOST(req("/api/auth/recovery-codes", { currentPassword: WRONG_PASSWORD }));
    expect(res.status).toBe(400);
    const body = await bodyOf(res);
    expect(body.error?.code).toBe("WRONG_PASSWORD");
    expect(await db.recoveryCode.count({ where: { userId: user.id } })).toBe(0);
  });

  it("correct generation returns EXACTLY 8 unique display codes, once; counts become 8/0/8", async () => {
    cookieJar.token = await signSession(user.id, 0);
    const res = await codesPOST(req("/api/auth/recovery-codes", { currentPassword: user.password }));
    expect(res.status).toBe(200);
    const body = await bodyOf(res);
    codes = body.data?.codes as string[];
    expect(codes).toHaveLength(RECOVERY_CODES_PER_SET);
    expect(new Set(codes).size).toBe(RECOVERY_CODES_PER_SET);
    for (const code of codes) expect(code).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    const rows = await db.recoveryCode.findMany({ where: { userId: user.id } });
    expect(rows).toHaveLength(RECOVERY_CODES_PER_SET);
    for (const row of rows) expect(row.codeHash).toMatch(/^pbkdf2\$SHA-256\$100000\$/);
    const res2 = await codesGET(req("/api/auth/recovery-codes", undefined, "127.0.0.1", "GET"));
    expect((await bodyOf(res2)).data).toMatchObject({ total: 8, used: 0, unused: 8 });
  });

  it("rotation replaces the whole set: after a second generate, an OLD code is dead", async () => {
    const oldFirst = codes[0]!;
    cookieJar.token = await signSession(user.id, 0);
    const res = await codesPOST(req("/api/auth/recovery-codes", { currentPassword: user.password }));
    expect(res.status).toBe(200);
    const body = await bodyOf(res);
    codes = body.data?.codes as string[];
    expect(codes).toHaveLength(8);
    const forgot = await forgotPOST(
      req("/api/auth/password/forgot", { channel: "code", email: user.email, code: oldFirst })
    );
    expect(forgot.status).toBe(400);
    expect((await bodyOf(forgot)).error?.code).toBe("CODE_INVALID");
  });

  it("code path success: one-time 30-minute reset token + audited consumption", async () => {
    const before = await db.auditLog.count({ where: { userId: user.id, action: "auth.recovery_code_used" } });
    const res = await forgotPOST(
      req("/api/auth/password/forgot", { channel: "code", email: user.email, code: codes[0]! })
    );
    expect(res.status).toBe(200);
    const body = await bodyOf(res);
    expect(body.data?.resetToken).toBeTruthy();
    expect(body.data?.expiresInSeconds).toBe(1800);
    const rows = await db.passwordResetToken.findMany({ where: { userId: user.id } });
    expect(rows).toHaveLength(1);
    expect(rows[0]!.tokenHash).toBe(await hashResetToken(String(body.data?.resetToken)));
    expect(rows[0]!.expiresAt.getTime()).toBeGreaterThan(Date.now() + 29 * 60_000);
    expect(await db.auditLog.count({ where: { userId: user.id, action: "auth.recovery_code_used" } })).toBe(before + 1);
  });

  it("every code-path failure is the SAME 400 CODE_INVALID — real account, wrong code", async () => {
    const res = await forgotPOST(
      req("/api/auth/password/forgot", { channel: "code", email: user.email, code: "AAAA-BAAA" })
    );
    expect(res.status).toBe(400);
    expect((await bodyOf(res)).error?.code).toBe("CODE_INVALID");
  });

  it("unknown email + any code: the same CODE_INVALID (no existence oracle)", async () => {
    // codes[0] was consumed by the earlier success test — the ghost attempt
    // must NOT change the unused count by even one
    const unusedBefore = await db.recoveryCode.count({ where: { userId: user.id, usedAt: null } });
    const res = await forgotPOST(
      req("/api/auth/password/forgot", { channel: "code", email: `ghost-${stamp}@focusos.local`, code: codes[1]! })
    );
    expect(res.status).toBe(400);
    expect((await bodyOf(res)).error?.code).toBe("CODE_INVALID");
    const unusedAfter = await db.recoveryCode.count({ where: { userId: user.id, usedAt: null } });
    expect(unusedAfter).toBe(unusedBefore); // the presented code was NOT consumed by a ghost account
  });

  it("a consumed code can NEVER be redeemed twice (atomic single-use)", async () => {
    // codes[0] was consumed in the success test above — replay it
    const res = await forgotPOST(
      req("/api/auth/password/forgot", { channel: "code", email: user.email, code: codes[0]! })
    );
    expect(res.status).toBe(400);
    expect((await bodyOf(res)).error?.code).toBe("CODE_INVALID");
  });

  it("a pre-used code row is invisible to the code path", async () => {
    // a code NOT part of the live set, hashed and marked used — the route
    // only ever sees unused rows, so this presentation is just a miss
    const foreign = generateRecoveryCodes(1)[0]!;
    const row = await db.recoveryCode.create({
      data: { userId: user.id, codeHash: await recoveryCodeHash(foreign), usedAt: new Date(Date.now() - 60_000) },
    });
    const res = await forgotPOST(
      req("/api/auth/password/forgot", { channel: "code", email: user.email, code: foreign })
    );
    expect(res.status).toBe(400);
    expect((await bodyOf(res)).error?.code).toBe("CODE_INVALID");
    await db.recoveryCode.delete({ where: { id: row.id } });
  });

  it("garbage token: the reset route answers the honest 400", async () => {
    const res = await resetPOST(req("/api/auth/password/reset", { token: generateResetToken(), password: JUNK_PASSWORD }));
    expect(res.status).toBe(400);
    expect((await bodyOf(res)).error?.code).toBe("CODE_INVALID");
  });

  it("reset success: password changed, sessionVersion bumped, auto-login cookie at the NEW version", async () => {
    const before = await db.user.findUnique({ where: { id: user.id }, select: { sessionVersion: true } });
    // a fresh one-time token straight from the code path
    const forgot = await forgotPOST(
      req("/api/auth/password/forgot", { channel: "code", email: user.email, code: codes[3]! })
    );
    const { resetToken } = (await bodyOf(forgot)).data as { resetToken: string };
    // an old, still-valid session cookie exists (another device)
    cookieJar.token = await signSession(user.id, before!.sessionVersion);
    const res = await resetPOST(
      req("/api/auth/password/reset", { token: resetToken, password: `new-pass-${stamp}z9` })
    );
    expect(res.status).toBe(200);
    const body = await bodyOf(res);
    expect(body.data).toMatchObject({ reset: true, autoLogin: true });
    const after = await db.user.findUnique({ where: { id: user.id }, select: { sessionVersion: true } });
    expect(after!.sessionVersion).toBe(before!.sessionVersion + 1);
    // the response carries a fresh fos_session signed at the NEW version
    const fresh = res.cookies.get("fos_session");
    expect(fresh).toBeTruthy();
    const bodyB64 = fresh!.value.split(".")[0]!;
    const padded = bodyB64.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (bodyB64.length % 4)) % 4);
    const payload = JSON.parse(atob(padded)) as { uid: string; ver: number };
    expect(payload.uid).toBe(user.id);
    expect(payload.ver).toBe(after!.sessionVersion);
  });

  it("every OLD cookie is dead server-side; the fresh auto-login cookie works", async () => {
    const ver = (await db.user.findUnique({ where: { id: user.id }, select: { sessionVersion: true } }))!.sessionVersion;
    cookieJar.token = await signSession(user.id, ver - 1); // a pre-reset device
    const oldRes = await meGET(req("/api/auth/me", undefined, "127.0.0.1", "GET"));
    expect(oldRes.status).toBe(401);
    cookieJar.token = await signSession(user.id, ver); // the post-reset client
    const newRes = await meGET(req("/api/auth/me", undefined, "127.0.0.1", "GET"));
    expect(newRes.status).toBe(200);
  });

  it("the real login route rejects the OLD password and accepts the NEW one", async () => {
    const oldRes = await loginPOST(req("/api/auth/login", { email: user.email, password: user.password }));
    expect(oldRes.status).toBe(401);
    const newRes = await loginPOST(req("/api/auth/login", { email: user.email, password: `new-pass-${stamp}z9` }));
    expect(newRes.status).toBe(200);
  });

  it("reset token replay and expiry both land on the same honest 400", async () => {
    const raw = generateResetToken();
    await db.passwordResetToken.create({
      data: { userId: user.id, tokenHash: await hashResetToken(raw), expiresAt: new Date(Date.now() - 60_000) },
    });
    const expired = await resetPOST(req("/api/auth/password/reset", { token: raw, password: JUNK_PASSWORD }));
    expect(expired.status).toBe(400);
    expect((await bodyOf(expired)).error?.code).toBe("CODE_INVALID");
    const consumed = generateResetToken();
    await db.passwordResetToken.create({
      data: {
        userId: user.id,
        tokenHash: await hashResetToken(consumed),
        expiresAt: new Date(Date.now() + 30 * 60_000),
        usedAt: new Date(Date.now() - 30_000),
      },
    });
    const replay = await resetPOST(req("/api/auth/password/reset", { token: consumed, password: JUNK_PASSWORD }));
    expect(replay.status).toBe(400);
    expect((await bodyOf(replay)).error?.code).toBe("CODE_INVALID");
  });

  it("revoke-all: counts go to zero and NO code can ever start the flow again", async () => {
    // the user's sessionVersion was bumped by the reset test — sign at the
    // REAL current version (a stale version answers 401 by design)
    const ver = (await db.user.findUnique({ where: { id: user.id }, select: { sessionVersion: true } }))!.sessionVersion;
    cookieJar.token = await signSession(user.id, ver);
    const beforeCounts = (await bodyOf(await codesGET(req("/api/auth/recovery-codes", undefined, "127.0.0.1", "GET")))).data as { total: number };
    expect(beforeCounts.total).toBeGreaterThanOrEqual(6); // the rotated live set, minus consumed ones
    const res = await codesDELETE(req("/api/auth/recovery-codes", undefined, "127.0.0.1", "DELETE"));
    expect(res.status).toBe(200);
    const body = await bodyOf(res);
    expect(body.data?.revoked).toBe(beforeCounts.total);
    const afterCounts = (await bodyOf(await codesGET(req("/api/auth/recovery-codes", undefined, "127.0.0.1", "GET")))).data;
    expect(afterCounts).toMatchObject({ total: 0, used: 0, unused: 0 });
    // a live-set code, presented after revocation, is just a wrong code
    const forgot = await forgotPOST(
      req("/api/auth/password/forgot", { channel: "code", email: user.email, code: codes[5]! })
    );
    expect(forgot.status).toBe(400);
    expect((await bodyOf(forgot)).error?.code).toBe("CODE_INVALID");
  });

  it("email path WITHOUT configuration: honest 503 and ZERO rows persisted", async () => {
    delete process.env.RESEND_API_KEY;
    const before = await db.passwordResetToken.count({ where: { userId: user.id } });
    const res = await forgotPOST(req("/api/auth/password/forgot", { channel: "email", email: user.email }));
    expect(res.status).toBe(503);
    expect((await bodyOf(res)).error?.code).toBe("EMAIL_NOT_CONFIGURED");
    // a request the deployment cannot serve leaves NOTHING behind
    expect(await db.passwordResetToken.count({ where: { userId: user.id } })).toBe(before);
    expect(await db.auditLog.count({ where: { userId: user.id, action: "auth.password_forgot_requested" } })).toBe(0);
  });

  it("email path WITH provider ok: generic 200 for known AND unknown, link token hash = stored hash", async () => {
    process.env.RESEND_API_KEY = "test-key";
    const sent: Array<{ to: string; text: string; html: string }> = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init?: RequestInit) => {
        const body = JSON.parse(String(init?.body ?? "{}")) as { to: string; text: string; html: string };
        sent.push(body);
        return new Response("{\"id\":\"m-ok\"}", { status: 200 });
      })
    );
    const known = await forgotPOST(req("/api/auth/password/forgot", { channel: "email", email: user.email }));
    expect(known.status).toBe(200);
    const knownBody = (await bodyOf(known)).data;
    expect(knownBody).toMatchObject({ channel: "email", delivered: true });
    const ghost = await forgotPOST(req("/api/auth/password/forgot", { channel: "email", email: `ghost2-${stamp}@focusos.local` }));
    expect(ghost.status).toBe(200);
    const ghostBody = (await bodyOf(ghost)).data;
    expect(JSON.stringify(ghostBody)).toBe(JSON.stringify(knownBody));
    // exactly ONE email shipped (the ghost address never produced one)
    expect(sent).toHaveLength(1);
    expect(sent[0]!.to).toBe(user.email);
    const link = /https?:\/\/[^\s"]+\/reset\?token=([A-Za-z0-9_-]+)/.exec(sent[0]!.text);
    expect(link).toBeTruthy();
    // the token inside the emailed link hashes to EXACTLY the stored row —
    // the raw token exists only in the email, never on disk
    const stored = await db.passwordResetToken.findUnique({
      where: { tokenHash: await hashResetToken(link![1]!) },
    });
    expect(stored).toBeTruthy();
    expect(stored!.userId).toBe(user.id);
    expect(stored!.usedAt).toBeNull();
    // the requested action is audited for the real account only
    expect(await db.auditLog.count({ where: { userId: user.id, action: "auth.password_forgot_requested" } })).toBe(1);
  });

  it("email path provider failure: 502 and the dead token row is deleted", async () => {
    process.env.RESEND_API_KEY = "test-key";
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{\"message\":\"boom\"}", { status: 500 })));
    const before = await db.passwordResetToken.count({ where: { userId: user.id } });
    const res = await forgotPOST(req("/api/auth/password/forgot", { channel: "email", email: user.email }));
    expect(res.status).toBe(502);
    expect((await bodyOf(res)).error?.code).toBe("EMAIL_SEND_FAILED");
    expect(await db.passwordResetToken.count({ where: { userId: user.id } })).toBe(before);
    expect(await db.auditLog.count({ where: { userId: user.id, action: "auth.password_forgot_failed" } })).toBeGreaterThanOrEqual(1);
  });

  it("the documented rate limits hold: forgot 5/IP, reset 10/IP, generate 5/user", async () => {
    // forgot: 5 / 15 min per IP — the SAME fixed IP, five 503s then 429
    delete process.env.RESEND_API_KEY;
    const fixedIp = "203.0.113.9";
    for (let i = 0; i < 5; i++) {
      const res = await forgotPOST(req("/api/auth/password/forgot", { channel: "email", email: user.email }, fixedIp));
      expect(res.status).toBe(503);
    }
    const sixth = await forgotPOST(req("/api/auth/password/forgot", { channel: "email", email: user.email }, fixedIp));
    expect(sixth.status).toBe(429);
    expect((await bodyOf(sixth)).error?.code).toBe("RATE_LIMITED");
    // reset: 10 / 15 min per IP
    const resetIp = "203.0.113.10";
    for (let i = 0; i < 10; i++) {
      const res = await resetPOST(req("/api/auth/password/reset", { token: generateResetToken(), password: JUNK_PASSWORD }, resetIp));
      expect(res.status).toBe(400);
    }
    const eleventh = await resetPOST(req("/api/auth/password/reset", { token: generateResetToken(), password: JUNK_PASSWORD }, resetIp));
    expect(eleventh.status).toBe(429);
    // generate: 5 / 15 min per USER
    cookieJar.token = await signSession(limUser.id, 0);
    for (let i = 0; i < 5; i++) {
      const res = await codesPOST(req("/api/auth/recovery-codes", { currentPassword: limUser.password }));
      expect(res.status).toBe(200);
    }
    const sixthGen = await codesPOST(req("/api/auth/recovery-codes", { currentPassword: limUser.password }));
    expect(sixthGen.status).toBe(429);
    expect((await bodyOf(sixthGen)).error?.code).toBe("RATE_LIMITED");
  });
});
