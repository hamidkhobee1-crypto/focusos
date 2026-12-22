/**
 * Integration — per-account brute-force ceiling on login (hardening wave
 * 0.27.0). The IP limiter (10 / 15 min) can never stop a DISTRIBUTED spray
 * against one account; the new inner ceiling derives the counter from the
 * audit trail itself (the wipe-all-data pattern): 10 `auth.login_failed`
 * rows inside the rolling window lock the account — even a CORRECT password
 * answers 429 ACCOUNT_LOCKED with Retry-After until the window expires.
 * Blocked attempts are audited as `auth.login_locked` and deliberately do
 * NOT count as failures, so a locked account cannot perpetually renew its
 * own lock. An unknown email never locks (no account state exists) and
 * still burns the SAME PBKDF2 cost via the decoy hash — the timing oracle
 * is closed; behaviorally the response stays the identical 401 envelope.
 */
import { beforeAll, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { hashPassword } from "@/lib/auth/password";

const state = vi.hoisted(() => ({ token: "" }));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (name === "fos_session" ? { value: state.token } : undefined),
  }),
}));

import { POST as loginPOST } from "@/app/api/auth/login/route";

let victim: { id: string; email: string; password: string };
let bystander: { id: string; email: string; password: string };
const stamp = Date.now();

function login(email: string, password: string, ip: string): NextRequest {
  return new NextRequest("http://localhost/api/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json", "x-forwarded-for": ip },
    body: JSON.stringify({ email, password }),
  });
}

/** Each request carries its own simulated source IP — independent IP budgets. */
let ipCounter = 0;
function freshIp(): string {
  ipCounter += 1;
  return `198.51.100.${ipCounter}`;
}

beforeAll(async () => {
  victim = {
    id: "",
    email: `lock-victim-${stamp}@focusos.local`,
    password: `victim-pass-${stamp}a1-A`,
  };
  const created = await db.user.create({
    data: {
      email: victim.email,
      name: "Lock Victim",
      passwordHash: await hashPassword(victim.password),
    },
  });
  victim.id = created.id;
  bystander = {
    id: "",
    email: `lock-bystander-${stamp}@focusos.local`,
    password: `bystander-pass-${stamp}a1-B`,
  };
  const createdB = await db.user.create({
    data: {
      email: bystander.email,
      name: "Lock Bystander",
      passwordHash: await hashPassword(bystander.password),
    },
  });
  bystander.id = createdB.id;
});

describe("per-account login lockout (audit-trail counter)", () => {
  it("10 distributed failures across fresh IPs accumulate without any 429 so far", async () => {
    // 10 failed attempts spread over 10 IPs — the per-IP limiter never
    // fires (1 attempt per IP), but the ACCOUNT counter reaches the ceiling.
    for (let i = 0; i < 10; i++) {
      const res = await loginPOST(login(victim.email, `wrong-pass-${i}`, freshIp()));
      expect(res.status).toBe(401);
      const body = (await res.json()) as { error: { code: string } };
      expect(body.error.code).toBe("INVALID_CREDENTIALS");
    }
    const failures = await db.auditLog.count({
      where: { userId: victim.id, action: "auth.login_failed" },
    });
    expect(failures).toBe(10);
  });

  it("the 11th attempt — even with the CORRECT password, from a fresh IP — is 429 ACCOUNT_LOCKED with Retry-After", async () => {
    const res = await loginPOST(login(victim.email, victim.password, freshIp()));
    expect(res.status).toBe(429);
    const header = res.headers.get("Retry-After");
    expect(header).not.toBeNull();
    expect(Number(header)).toBeGreaterThanOrEqual(1);
    expect(Number(header)).toBeLessThanOrEqual(900);
    const body = (await res.json()) as {
      ok: boolean;
      error: { code: string; details?: { retryAfterSeconds?: number } };
    };
    expect(body.ok).toBe(false);
    expect(body.error.code).toBe("ACCOUNT_LOCKED");
    expect(body.error.details?.retryAfterSeconds).toBe(Number(header));
    const locked = await db.auditLog.count({
      where: { userId: victim.id, action: "auth.login_locked" },
    });
    expect(locked).toBeGreaterThanOrEqual(1);
  });

  it("blocked attempts are audited as login_locked — they never extend the failure count", async () => {
    for (let i = 0; i < 3; i++) {
      const res = await loginPOST(login(victim.email, `still-wrong-${i}`, freshIp()));
      expect(res.status).toBe(429);
    }
    const failures = await db.auditLog.count({
      where: { userId: victim.id, action: "auth.login_failed" },
    });
    expect(failures).toBe(10); // unchanged — the lock cannot renew itself
  });

  it("an unknown email NEVER locks: every attempt stays the identical 401", async () => {
    for (let i = 0; i < 4; i++) {
      const res = await loginPOST(login(`ghost-${stamp}-${i}@focusos.local`, "whatever-1x-Y", freshIp()));
      expect(res.status).toBe(401);
      const body = (await res.json()) as { error: { code: string } };
      expect(body.error.code).toBe("INVALID_CREDENTIALS");
    }
    const lockedGhost = await db.auditLog.count({
      where: { action: "auth.login_locked", meta: { contains: `ghost-${stamp}` } },
    });
    expect(lockedGhost).toBe(0);
  });

  it("a DIFFERENT account behind the same attack keeps logging in (isolation)", async () => {
    const res = await loginPOST(login(bystander.email, bystander.password, freshIp()));
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean; data: { user: { id: string } } };
    expect(body.ok).toBe(true);
    expect(body.data.user.id).toBe(bystander.id);
  });
});
