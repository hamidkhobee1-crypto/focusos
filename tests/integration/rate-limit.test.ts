/**
 * Integration — Phase G durable rate limiting.
 *
 * The durable counter must behave like a real limiter against the REAL test
 * database (local sqlite via the same libsql adapter production uses): allow
 * up to max, block with an honest retry window, reset on a new window, and
 * isolate keys. The degradation contract (durable impl unreachable →
 * per-isolate window still bounds the request) is exercised with an injected
 * throwing implementation — the same parameter production defaults to the
 * real Turso-backed counter.
 *
 * Date is pinned with vitest fake timers (Date only) so fixed-window
 * boundaries are deterministic — no sleeps, no flaky minute-boundary races.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { randomUUID } from "node:crypto";
import {
  checkRateLimit,
  checkRateLimitDurable,
  enforceRateLimit,
} from "@/lib/api/rate-limit";

const PREFIX = `test-${randomUUID()}`;
// Aligned nowhere special; window math is done by the limiter itself.
const T0 = 1_800_000_000_000;

beforeAll(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(T0);
});

afterAll(() => {
  vi.useRealTimers();
});

describe("durable rate limit (Phase G)", () => {
  afterEach(() => {
    vi.setSystemTime(T0);
  });

  it("allows up to max then blocks with an honest retry window", async () => {
    const key = `${PREFIX}:block`;
    for (let i = 0; i < 3; i++) {
      const r = await checkRateLimitDurable(key, 3, 3_600_000);
      expect(r.allowed).toBe(true);
    }
    const blocked = await checkRateLimitDurable(key, 3, 3_600_000);
    expect(blocked.allowed).toBe(false);
    expect(blocked.remaining).toBe(0);
    expect(blocked.retryAfterSeconds).toBeGreaterThan(0);
  });

  it("a new window resets the bucket (fixed-window semantics)", async () => {
    const key = `${PREFIX}:roll`;
    for (let i = 0; i < 2; i++) {
      expect((await checkRateLimitDurable(key, 2, 2_000)).allowed).toBe(true);
    }
    expect((await checkRateLimitDurable(key, 2, 2_000)).allowed).toBe(false);
    // Two full window sizes later the bucket MUST be fresh — deterministic
    // because the clock is pinned and advanced, not slept.
    vi.setSystemTime(T0 + 4_200);
    const fresh = await checkRateLimitDurable(key, 2, 2_000);
    expect(fresh.allowed).toBe(true);
    expect(fresh.remaining).toBe(1); // count=1 in the new window
  });

  it("rejects windows that are not second-granular (binding contract)", async () => {
    await expect(checkRateLimitDurable(`${PREFIX}:subsec`, 3, 120)).rejects.toThrow(
      /multiple of 1000/
    );
  });

  it("keys are isolated from each other", async () => {
    const a = `${PREFIX}:iso-a`;
    const b = `${PREFIX}:iso-b`;
    for (let i = 0; i < 3; i++) await checkRateLimitDurable(a, 3, 3_600_000);
    expect((await checkRateLimitDurable(a, 3, 3_600_000)).allowed).toBe(false);
    expect((await checkRateLimitDurable(b, 3, 3_600_000)).allowed).toBe(true);
  });

  it("combined gate: durable counter unreachable → per-isolate window still bounds the request (honest degradation)", async () => {
    const key = `${PREFIX}:fallback`;
    const throwingDurable = async () => {
      throw new Error("db unreachable");
    };
    const r = await enforceRateLimit(key, 5, 3_600_000, throwingDurable);
    expect(r.allowed).toBe(true); // L1 allowed it; degradation must NOT lock users out
  });

  it("combined gate: blocked when the per-isolate layer blocks even if durable would allow", async () => {
    const key = `${PREFIX}:l1-block`;
    const alwaysAllowDurable = async () => ({ allowed: true, remaining: 1, retryAfterSeconds: 0 });
    for (let i = 0; i < 2; i++) {
      await enforceRateLimit(key, 2, 3_600_000, alwaysAllowDurable);
    }
    const r = await enforceRateLimit(key, 2, 3_600_000, alwaysAllowDurable);
    expect(r.allowed).toBe(false);
    expect(r.retryAfterSeconds).toBeGreaterThan(0);
  });

  it("combined gate: blocked when the durable layer blocks even if the local window has room", async () => {
    const key = `${PREFIX}:l2-block`;
    const fullDurable = async () => ({ allowed: false, remaining: 0, retryAfterSeconds: 42 });
    const r = await enforceRateLimit(key, 10, 3_600_000, fullDurable);
    expect(r.allowed).toBe(false);
    expect(r.retryAfterSeconds).toBe(42);
  });

  it("circuit breaker: opens after consecutive failures, blocks fast, then recovers", async () => {
    const key = `${PREFIX}:breaker`;
    // Real DB call first — proves the durable path itself works.
    expect((await checkRateLimitDurable(key, 10, 3_600_000)).allowed).toBe(true);
    const state = (globalThis as Record<string, unknown>).__focusosDurableBreaker as
      | { failures: number; openUntil: number }
      | undefined;
    expect(state).toBeDefined();
    // Simulate the failure counter having just reached the threshold.
    state!.failures = 3;
    state!.openUntil = Date.now() + 60_000;
    await expect(checkRateLimitDurable(key, 10, 3_600_000)).rejects.toThrow(/circuit open/);
    // Cooldown over (clock pinned) → the real path runs again.
    state!.openUntil = 0;
    state!.failures = 0;
    expect((await checkRateLimitDurable(key, 10, 3_600_000)).allowed).toBe(true);
    expect(state!.failures).toBe(0);
  });

  it("in-memory limiter contract is unchanged", () => {
    const key = `${PREFIX}:mem`;
    for (let i = 0; i < 3; i++) expect(checkRateLimit(key, 3, 3_600_000).allowed).toBe(true);
    expect(checkRateLimit(key, 3, 3_600_000).allowed).toBe(false);
  });
});
