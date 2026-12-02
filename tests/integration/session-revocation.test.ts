/**
 * Integration — Phase E session revocation: the sessionVersion column exists
 * with default 0 (migration proof), and incrementing it (what the password
 * route does) makes every previously signed cookie unusable server-side.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { hashPassword } from "@/lib/auth/password";
import { isSessionVersionUsable, signSession, verifySession } from "@/lib/auth/session";

let userId: string;
let email: string;

beforeAll(async () => {
  email = `test-session-revoke-${Date.now()}@focusos.local`;
  const user = await db.user.create({
    data: {
      email,
      name: "Session Revoke Test",
      passwordHash: await hashPassword("Password123"),
      settings: { create: { timezone: "Asia/Tehran", dailyCapacityMinutes: 180 } },
    },
  });
  userId = user.id;
});

describe("session revocation on password change", () => {
  it("new users start at sessionVersion 0 (additive migration default)", async () => {
    const user = await db.user.findUnique({ where: { id: userId } });
    expect(user?.sessionVersion).toBe(0);
  });

  it("a cookie signed at version 0 is usable before any password change", async () => {
    const token = await signSession(userId, 0);
    const payload = await verifySession(token);
    expect(payload?.uid).toBe(userId);
    expect(isSessionVersionUsable(payload?.ver, 0)).toBe(true);
  });

  it("after a version bump the old cookie is dead and the new one works", async () => {
    const oldPayload = await verifySession(await signSession(userId, 0));
    await db.user.update({ where: { id: userId }, data: { sessionVersion: { increment: 1 } } });
    const bumped = await db.user.findUnique({ where: { id: userId } });
    expect(bumped?.sessionVersion).toBe(1);
    expect(isSessionVersionUsable(oldPayload?.ver, bumped?.sessionVersion ?? 0)).toBe(false);
    const newPayload = await verifySession(await signSession(userId, 1));
    expect(isSessionVersionUsable(newPayload?.ver, bumped?.sessionVersion ?? 0)).toBe(true);
  });

  it("every further bump invalidates all older cookies (all devices)", async () => {
    await db.user.update({ where: { id: userId }, data: { sessionVersion: { increment: 1 } } });
    const v2 = await db.user.findUnique({ where: { id: userId } });
    expect(v2?.sessionVersion).toBe(2);
    for (const ver of [0, 1]) {
      const payload = await verifySession(await signSession(userId, ver));
      expect(isSessionVersionUsable(payload?.ver, v2?.sessionVersion ?? 0)).toBe(false);
    }
    const current = await verifySession(await signSession(userId, 2));
    expect(isSessionVersionUsable(current?.ver, v2?.sessionVersion ?? 0)).toBe(true);
  });
});
