/**
 * Phase E — session-version compatibility: a cookie signed before a password
 * change must stop verifying server-side, while pre-Phase-E cookies (no
 * `ver`) keep working until the user's first password change (version 0).
 */
import { describe, expect, it } from "vitest";
import {
  isSessionVersionUsable,
  signSession,
  verifySession,
} from "@/lib/auth/session";

describe("isSessionVersionUsable — compatibility matrix", () => {
  it("legacy cookie (no ver) matches a version-0 user", () => {
    expect(isSessionVersionUsable(undefined, 0)).toBe(true);
  });

  it("legacy cookie is rejected after the first password change", () => {
    expect(isSessionVersionUsable(undefined, 1)).toBe(false);
  });

  it("matching version is usable, mismatched is not", () => {
    expect(isSessionVersionUsable(0, 0)).toBe(true);
    expect(isSessionVersionUsable(1, 1)).toBe(true);
    expect(isSessionVersionUsable(3, 3)).toBe(true);
    expect(isSessionVersionUsable(0, 1)).toBe(false);
    expect(isSessionVersionUsable(1, 2)).toBe(false);
    expect(isSessionVersionUsable(2, 1)).toBe(false);
  });
});

describe("signSession / verifySession — version roundtrip", () => {
  it("signed version survives the HMAC roundtrip", async () => {
    const token = await signSession("user-abc", 3);
    const payload = await verifySession(token);
    expect(payload).not.toBeNull();
    expect(payload?.uid).toBe("user-abc");
    expect(payload?.ver).toBe(3);
  });

  it("default signSession carries version 0", async () => {
    const payload = await verifySession(await signSession("user-abc"));
    expect(payload?.ver).toBe(0);
  });

  it("a valid body with a broken signature is rejected", async () => {
    const token = await signSession("user-abc", 1);
    const body = token.split(".")[0];
    const forged = `${body}.AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA`;
    expect(await verifySession(forged)).toBeNull();
  });
});
