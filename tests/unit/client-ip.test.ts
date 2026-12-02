/**
 * Unit — clientIp header precedence (Phase G hardening).
 *
 * Live-proven on production (Phase G): trusting client-controlled
 * X-Forwarded-IP first meant every request behind the Cloudflare edge
 * counted into a different limiter bucket (no 429 ever fired) and let an
 * attacker rotate XFF to bypass every IP-based control. CF-Connecting-IP is
 * set by Cloudflare itself and cannot be spoofed — it must win.
 */
import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { clientIp } from "@/lib/api/origin";

const req = (headers: Record<string, string>) =>
  new NextRequest("https://focusos.example/api/auth/login", { headers });

describe("clientIp header precedence", () => {
  it("prefers CF-Connecting-IP — the Cloudflare-authoritative address", () => {
    expect(
      clientIp(req({ "cf-connecting-ip": "198.51.100.7", "x-forwarded-for": "6.6.6.6" }))
    ).toBe("198.51.100.7");
  });

  it("XFF can no longer override a present CF-Connecting-IP (spoof-proof)", () => {
    expect(
      clientIp(req({ "cf-connecting-ip": "198.51.100.7", "x-forwarded-for": "9.9.9.9, 8.8.8.8" }))
    ).toBe("198.51.100.7");
  });

  it("falls back to the first XFF hop on non-Cloudflare hosts", () => {
    expect(clientIp(req({ "x-forwarded-for": "203.0.113.9, 10.0.0.1" }))).toBe("203.0.113.9");
  });

  it("returns the local marker when neither header exists", () => {
    expect(clientIp(req({}))).toBe("local");
  });
});
