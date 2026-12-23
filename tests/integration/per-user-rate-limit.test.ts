/**
 * Integration — per-identity rate limiting inside withApi (security audit fix).
 *
 * The old contract keyed EVERY route budget by client IP. On authenticated
 * routes that had two defects: a shared office/NAT IP let one user exhaust
 * another user's budget, and one user's abuse throttled an entire team. The
 * fix limits authenticated requests per USER and keeps the IP key only for
 * anonymous traffic.
 *
 * Pinned here through the real wrapper (withApi) with a tiny in-file route:
 *  1. user A drains a 2-request budget → A gets 429;
 *  2. user B — SAME simulated IP, different session — is NOT throttled;
 *  3. anonymous requests still key by IP (the anonymous budget drains to 429).
 */
import { beforeAll, afterAll, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { hashPassword } from "@/lib/auth/password";
import { signSession } from "@/lib/auth/session";
import { checkRateLimit } from "@/lib/api/rate-limit";

const state = vi.hoisted(() => ({ token: "" }));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (name === "fos_session" ? { value: state.token } : undefined),
  }),
}));

// Imported AFTER the mock so the wrapper picks up the mocked cookie reader.
const { withApi, jsonOk } = await import("@/lib/api/response");

let userA: { id: string };
let userB: { id: string };
let tokenA = "";
let tokenB = "";

/** Unique key per run — the L1 window map and the durable table are shared. */
const RUN = `${Date.now()}-${Math.floor(Math.random() * 1e9)}`;
const AUTH_ROUTE_KEY = `test:authed:${RUN}`;
const ANON_ROUTE_KEY = `test:anon:${RUN}`;

const authedHandler = withApi(
  { auth: true, rateLimit: { max: 2, windowMs: 60_000, key: AUTH_ROUTE_KEY } },
  async ({ user }) => jsonOk({ who: user?.id })
);

const anonHandler = withApi(
  { auth: false, rateLimit: { max: 2, windowMs: 60_000, key: ANON_ROUTE_KEY } },
  async () => jsonOk({ who: "anonymous" })
);

function postAuthed(ip: string): NextRequest {
  return new NextRequest("http://localhost/api/test", {
    method: "POST",
    headers: { "content-type": "application/json", "x-forwarded-for": ip },
    body: "{}",
  });
}

beforeAll(async () => {
  const stamp = Date.now();
  userA = await db.user.create({
    data: {
      email: `rate-a-${stamp}@focusos.local`,
      name: "Rate A",
      passwordHash: await hashPassword(`rate-pass-${stamp}a1-A`),
    },
  });
  userB = await db.user.create({
    data: {
      email: `rate-b-${stamp}@focusos.local`,
      name: "Rate B",
      passwordHash: await hashPassword(`rate-pass-${stamp}a1-B`),
    },
  });
  tokenA = await signSession(userA.id, 0);
  tokenB = await signSession(userB.id, 0);
});

afterAll(async () => {
  // Durable buckets of this run go home with the per-worker test DB.
});

describe("per-user rate limiting (withApi identity contract)", () => {
  it("user A drains their own budget and gets 429", async () => {
    state.token = tokenA;
    const sharedIp = "203.0.113.7";
    const r1 = await authedHandler(postAuthed(sharedIp));
    const r2 = await authedHandler(postAuthed(sharedIp));
    const r3 = await authedHandler(postAuthed(sharedIp));
    expect(r1.status).toBe(200);
    expect(r2.status).toBe(200);
    expect(r3.status).toBe(429);
    const body = (await r3.json()) as { ok: boolean; error: { code: string } };
    expect(body.ok).toBe(false);
    expect(body.error.code).toBe("RATE_LIMITED");
  });

  it("user B behind the SAME IP keeps an independent budget", async () => {
    state.token = tokenB;
    const sharedIp = "203.0.113.7"; // identical to user A's simulated IP
    const r1 = await authedHandler(postAuthed(sharedIp));
    const r2 = await authedHandler(postAuthed(sharedIp));
    expect(r1.status).toBe(200);
    expect(r2.status).toBe(200);
    const r3 = await authedHandler(postAuthed(sharedIp));
    expect(r3.status).toBe(429); // B's OWN budget now drained — exactly 2 + 2
  });

  it("anonymous requests still key by IP", async () => {
    state.token = "";
    const ip = `198.51.100.${Math.floor(Math.random() * 250) + 1}`;
    // Drain the anonymous IP budget first (2 requests), then a 3rd is 429.
    expect((await anonHandler(postAuthed(ip))).status).toBe(200);
    expect((await anonHandler(postAuthed(ip))).status).toBe(200);
    expect((await anonHandler(postAuthed(ip))).status).toBe(429);
  });

  it("L1 contract unchanged: distinct identities never share a window", () => {
    const k = `l1-isolation-${RUN}`;
    checkRateLimit(`${k}:user:a`, 1, 60_000);
    expect(checkRateLimit(`${k}:user:a`, 1, 60_000).allowed).toBe(false);
    expect(checkRateLimit(`${k}:user:b`, 1, 60_000).allowed).toBe(true);
  });
});
