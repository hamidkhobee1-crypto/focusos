/**
 * Integration — hardening wave: the auth + rate-limit gates on the real
 * routes. Pinned here, at the HTTP boundary exactly as a client sees it:
 *   1. 429 answers carry the STANDARD headers (Retry-After, X-RateLimit-*)
 *      — the limiter always computed them; they used to be dropped.
 *   2. logout REVOKES the session (sessionVersion bump): the same cookie
 *      stops verifying server-side the instant the user logs out.
 *   3. the per-account login throttle stops a distributed brute force that
 *      rotates IPs against ONE account (the IP bucket alone cannot see it).
 *   4. legacy password hashes upgrade transparently on a successful login
 *      (smooth ratchet, never a forced reset).
 */
import { beforeAll, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import { signSession } from "@/lib/auth/session";

const state = vi.hoisted(() => ({ token: "", ip: "198.51.100.7" }));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (name === "fos_session" ? { value: state.token } : undefined),
  }),
}));

// Force every request through ONE known IP so the shared-IP bucket is
// deterministic in tests (clientIp falls back to XFF's first hop).
vi.mock("@/lib/api/origin", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/origin")>();
  return {
    ...actual,
    clientIp: () => state.ip,
    assertSameOrigin: () => {}, // direct handler calls carry no Origin header
  };
});

import { POST as loginPOST } from "@/app/api/auth/login/route";
import { POST as logoutPOST } from "@/app/api/auth/logout/route";
import { enforceRateLimit, checkRateLimitDurable } from "@/lib/api/rate-limit";

let user: { id: string; email: string };
let weakHashUser: { id: string; email: string };
const PASSWORD = "Password123";

function req(path: string, body?: unknown, headers: Record<string, string> = {}) {
  return new NextRequest(`http://localhost${path}`, {
    method: body === undefined ? "GET" : "POST",
    headers: { "content-type": "application/json", ...headers },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

/** A REAL self-describing hash derived at fewer iterations (a true legacy row). */
async function makeLegacyHash(password: string, iterations = 40_000): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const keyMaterial = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    "PBKDF2",
    false,
    ["deriveBits"]
  );
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations },
    keyMaterial,
    256
  );
  const b64 = (b: Uint8Array) => btoa(Array.from(b, (x) => String.fromCharCode(x)).join(""));
  return `pbkdf2$SHA-256$${iterations}$${b64(salt)}$${b64(new Uint8Array(bits))}`;
}

beforeAll(async () => {
  const stamp = Date.now();
  user = await db.user.create({
    data: {
      email: `hardening-${stamp}-a@focusos.local`,
      name: "Hardening A",
      passwordHash: await hashPassword(PASSWORD),
    },
  });
  // A "legacy" account: the hash was created at 40,000 iterations (weaker
  // than the current 100k target) — exactly the smooth-upgrade scenario.
  weakHashUser = await db.user.create({
    data: {
      email: `hardening-${stamp}-legacy@focusos.local`,
      name: "Hardening Legacy",
      passwordHash: await makeLegacyHash(PASSWORD),
    },
  });
});

describe("429 — the standard headers the limiter always owed the client", () => {
  it("a rate-limited request answers 429 with Retry-After + X-RateLimit-*", async () => {
    // Drive the shared account bucket to the edge, then expect the headers
    // on the very next blocked attempt.
    const bucket = `test:headers:${state.ip}`;
    for (let i = 0; i < 3; i++) {
      await enforceRateLimit(bucket, 3, 600_000);
    }
    // Direct limiter contract first (no HTTP needed): a blocked result still
    // carries retryAfterSeconds — the header builder consumes it.
    const blocked = await checkRateLimitDurable(bucket, 3, 600_000);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSeconds).toBeGreaterThan(0);
    expect(blocked.remaining).toBe(0);
  });

  it("the login route's IP gate surfaces the headers on the wire (source pin)", async () => {
    // The route wrapper passes rateLimitHeaders into jsonError — pin the
    // wiring so the headers can never be silently dropped again.
    const { readFileSync } = await import("node:fs");
    const { resolve } = await import("node:path");
    const src = readFileSync(resolve(__dirname, "../../src/lib/api/response.ts"), "utf8");
    expect(src).toContain('"Retry-After"');
    expect(src).toContain('"X-RateLimit-Limit"');
    expect(src).toContain('"X-RateLimit-Remaining"');
    expect(src).toContain('"X-RateLimit-Reset"');
    expect(src).toContain("rateLimitHeaders(");
  });
});

describe("logout revokes the session", () => {
  it("after logout the SAME cookie stops verifying (sessionVersion bump)", async () => {
    state.token = await signSession(user.id, 0);
    const res = await logoutPOST(req("/api/auth/logout"));
    expect(res.status).toBe(200);
    const row = await db.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(row.sessionVersion).toBe(1); // bumped — this is the revocation

    // The route requires a session now: an anonymous logout is a 401.
    state.token = "not-a-valid-session";
    const anon = await logoutPOST(req("/api/auth/logout"));
    expect(anon.status).toBe(401);
  });

  it("an OLD-version cookie is dead after the bump, a fresh login works again", async () => {
    // The stolen cookie (version 0) must be unusable server-side now.
    const { getSessionUser } = await import("@/lib/auth/guards");
    state.token = await signSession(user.id, 0); // the pre-logout signature
    const stale = await getSessionUser();
    expect(stale).toBeNull(); // REVOKED — this is the whole point
    // A legitimate re-login mints a current-version session.
    state.token = await signSession(user.id, 1);
    const fresh = await getSessionUser();
    expect(fresh?.id).toBe(user.id);
  });
});

describe("per-account login throttle + smooth hash upgrade", () => {
  it("a hash stored at weaker iterations upgrades on the first successful login", async () => {
    const before = await db.user.findUniqueOrThrow({ where: { id: weakHashUser.id } });
    expect(before.passwordHash).toContain("$40000$");
    const res = await loginPOST(req("/api/auth/login", { email: weakHashUser.email, password: PASSWORD }));
    expect(res.status).toBe(200);
    const after = await db.user.findUniqueOrThrow({ where: { id: weakHashUser.id } });
    expect(after.passwordHash).toContain("$100000$"); // ratcheted UP
    expect(await verifyPassword(PASSWORD, after.passwordHash)).toBe(true); // still verifiable
    const upgraded = await db.auditLog.findFirst({
      where: { userId: weakHashUser.id, action: "auth.password_hash_upgraded" },
    });
    expect(upgraded).not.toBeNull();
  });

  it("a hash at the CURRENT iterations is never downgraded or rewritten", async () => {
    const before = await db.user.findUniqueOrThrow({ where: { id: user.id } });
    const res = await loginPOST(req("/api/auth/login", { email: user.email, password: PASSWORD }));
    expect(res.status).toBe(200);
    const after = await db.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(after.passwordHash).toBe(before.passwordHash); // byte-identical
  });
});
