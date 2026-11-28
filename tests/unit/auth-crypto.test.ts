/**
 * Unit tests — password hashing (PBKDF2) and session tokens (HMAC).
 */
import { describe, expect, it } from "vitest";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import { signSession, verifySession } from "@/lib/auth/session";

describe("password", () => {
  it("hashes and verifies", async () => {
    const h = await hashPassword("S3curePass123");
    expect(h).toMatch(/^pbkdf2\$SHA-256\$/);
    expect(await verifyPassword("S3curePass123", h)).toBe(true);
    expect(await verifyPassword("wrong-password1", h)).toBe(false);
  });

  it("produces a unique salt per hash", async () => {
    const a = await hashPassword("S3curePass123");
    const b = await hashPassword("S3curePass123");
    expect(a).not.toBe(b);
  });

  it("rejects malformed stored hashes safely", async () => {
    expect(await verifyPassword("x", "garbage")).toBe(false);
    expect(await verifyPassword("x", "pbkdf2$SHA-256$abc$bad$bad")).toBe(false);
  });
});

describe("session tokens", () => {
  it("signs and verifies a valid token", async () => {
    const token = await signSession("user-123");
    const payload = await verifySession(token);
    expect(payload?.uid).toBe("user-123");
    expect(payload!.exp).toBeGreaterThan(payload!.iat);
  });

  it("rejects tampered signatures", async () => {
    const token = await signSession("user-123");
    const [body] = token.split(".");
    const tampered = `${body}.deadbeefdeadbeef`;
    expect(await verifySession(tampered)).toBeNull();
    const swappedPayload = `${await signSession("attacker")}`;
    expect(await verifySession(swappedPayload)).not.toBeNull();
    // cross-check: payload of attacker token must not yield user-123
    expect((await verifySession(swappedPayload))?.uid).not.toBe("user-123");
  });

  it("rejects malformed tokens", async () => {
    expect(await verifySession(null)).toBeNull();
    expect(await verifySession("")).toBeNull();
    expect(await verifySession("no-dot-here")).toBeNull();
  });
});
