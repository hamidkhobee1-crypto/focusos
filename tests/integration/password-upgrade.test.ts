/**
 * Integration — transparent PBKDF2 hash upgrade on login (security audit fix).
 *
 * The stored hash format is self-describing (`pbkdf2$sha256$<iterations>$…`),
 * so a row created under an OLDER lower iteration default still verifies —
 * old accounts must NEVER be locked out by an upgrade. The fix: every
 * successful login re-hashes the same verified password at the CURRENT
 * target. Pinned here through the real login route:
 *   1. a legacy (1,000-iteration) account logs in successfully;
 *   2. after that login the STORED hash uses the current iteration target;
 *   3. the same password still verifies against the upgraded row;
 *   4. a wrong password never upgrades anything;
 *   5. a malformed stored row is never "upgraded" (needsHashUpgrade=false).
 */
import { beforeAll, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import {
  hashPassword,
  needsHashUpgrade,
  storedIterations,
  verifyPassword,
} from "@/lib/auth/password";

import { POST as loginPOST } from "@/app/api/auth/login/route";

const encoder = new TextEncoder();

/** Derive a PBKDF2-SHA256 hash at an EXPLICIT legacy iteration count. */
async function deriveAt(password: string, salt: Uint8Array, iterations: number): Promise<Uint8Array> {
  const keyMaterial = await crypto.subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, [
    "deriveBits",
  ]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: salt as BufferSource, iterations },
    keyMaterial,
    256
  );
  return new Uint8Array(bits);
}

function toB64(bytes: Uint8Array): string {
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary);
}

async function legacyHash(password: string, iterations: number): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const hash = await deriveAt(password, salt, iterations);
  // The stored format spells the algorithm exactly like src/lib/auth/password.ts.
  return `pbkdf2$SHA-256$${iterations}$${toB64(salt)}$${toB64(hash)}`;
}

function loginReq(email: string, password: string): NextRequest {
  return new NextRequest("http://localhost/api/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json", "x-forwarded-for": "192.0.2.55" },
    body: JSON.stringify({ email, password }),
  });
}

const PASSWORD = "legacy-pass-2026-Aa1!";

let legacyUser: { id: string; email: string };
let legacyHashValue = "";

beforeAll(async () => {
  const stamp = Date.now();
  legacyHashValue = await legacyHash(PASSWORD, 1_000);
  legacyUser = await db.user.create({
    data: {
      email: `legacy-up-${stamp}@focusos.local`,
      name: "Legacy Upgrade",
      passwordHash: legacyHashValue,
    },
  });
});

describe("transparent password hash upgrade on login", () => {
  it("a legacy (low-iteration) account logs in WITHOUT lockout", async () => {
    const res = await loginPOST(loginReq(legacyUser.email, PASSWORD));
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean };
    expect(body.ok).toBe(true);
  });

  it("after the login the STORED hash is upgraded to the current target", async () => {
    const row = await db.user.findUniqueOrThrow({
      where: { id: legacyUser.id },
      select: { passwordHash: true },
    });
    expect(row.passwordHash).not.toBe(legacyHashValue);
    expect(storedIterations(row.passwordHash)).toBeGreaterThanOrEqual(
      storedIterations(legacyHashValue)! * 10
    );
    expect(needsHashUpgrade(row.passwordHash)).toBe(false);
  });

  it("the same password still verifies against the upgraded row", async () => {
    const row = await db.user.findUniqueOrThrow({
      where: { id: legacyUser.id },
      select: { passwordHash: true },
    });
    expect(await verifyPassword(PASSWORD, row.passwordHash)).toBe(true);
  });

  it("a wrong password never upgrades anything", async () => {
    const stamp = Date.now();
    const victim = await db.user.create({
      data: {
        email: `legacy-wrong-${stamp}@focusos.local`,
        name: "Wrong Password Probe",
        passwordHash: await legacyHash(PASSWORD, 1_000),
      },
    });
    const res = await loginPOST(loginReq(victim.email, "definitely-wrong-999"));
    expect(res.status).toBe(401);
    const row = await db.user.findUniqueOrThrow({
      where: { id: victim.id },
      select: { passwordHash: true },
    });
    expect(storedIterations(row.passwordHash)).toBe(1_000);
  });

  it("a malformed stored hash is treated as not-upgradable, not as weak", () => {
    expect(storedIterations("garbage")).toBeNull();
    expect(storedIterations("pbkdf2$sha256$notanumber$s$h")).toBeNull();
    expect(needsHashUpgrade("garbage")).toBe(false);
  });

  it("a current-target hash does not need an upgrade", async () => {
    const fresh = await hashPassword(PASSWORD);
    expect(needsHashUpgrade(fresh)).toBe(false);
  });
});
