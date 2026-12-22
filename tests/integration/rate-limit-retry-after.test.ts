/**
 * Integration — the standard Retry-After header on every 429 (hardening wave
 * 0.27.0). The limiter always computed the exact remaining seconds; the old
 * envelope dropped them, leaving clients to guess. Pinned here through the
 * real wrapper (withApi): a drained budget answers 429 with BOTH the
 * machine-readable `Retry-After` header (RFC 9110 §10.2.1, delta-seconds)
 * and the same number inside the stable error envelope.
 */
import { describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const state = vi.hoisted(() => ({ token: "" }));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (name === "fos_session" ? { value: state.token } : undefined),
  }),
}));

const { withApi, jsonOk } = await import("@/lib/api/response");

/** Unique key per run — the L1 window map and the durable table are shared. */
const RUN = `${Date.now()}-${Math.floor(Math.random() * 1e9)}`;
/** ONE identity for the whole file — the budget is drained across both tests. */
const SAME_IP = `192.0.2.${Math.floor(Math.random() * 200) + 10}`;

const handler = withApi(
  { auth: false, rateLimit: { max: 1, windowMs: 60_000, key: `test:retry-after:${RUN}` } },
  async () => jsonOk({ fine: true })
);

function post(ip: string): NextRequest {
  return new NextRequest("http://localhost/api/test", {
    method: "POST",
    headers: { "content-type": "application/json", "x-forwarded-for": ip },
    body: "{}",
  });
}

describe("429 carries the standard Retry-After", () => {
  it("the first request within budget passes", async () => {
    const res = await handler(post(SAME_IP));
    expect(res.status).toBe(200);
  });

  it("the drained budget answers 429 with Retry-After header AND envelope seconds", async () => {
    const res = await handler(post(SAME_IP));
    expect(res.status).toBe(429);
    const header = res.headers.get("Retry-After");
    expect(header).not.toBeNull();
    const seconds = Number(header);
    expect(Number.isInteger(seconds)).toBe(true);
    expect(seconds).toBeGreaterThanOrEqual(1);
    expect(seconds).toBeLessThanOrEqual(60);
    const body = (await res.json()) as {
      ok: boolean;
      error: { code: string; details?: { retryAfterSeconds?: number } };
    };
    expect(body.ok).toBe(false);
    expect(body.error.code).toBe("RATE_LIMITED");
    expect(body.error.details?.retryAfterSeconds).toBe(seconds);
  });
});
