/**
 * Rate limiting — two honest layers.
 *
 * L1 (fast path): per-isolate in-memory sliding window. Cheap, always on,
 * unchanged since the early phases.
 *
 * L2 (durable, Phase G): a fixed-window counter persisted in the shared
 * database (RateLimitWindow table, one row per `${name}:${ip}` key). Every
 * runtime isolate increments the SAME row via an atomic UPSERT … RETURNING,
 * so the limit is truly uniform — closing the documented Phase F finding
 * that the per-isolate window made client-visible limiting non-deterministic
 * under multi-isolate traffic.
 *
 * Degradation contract (honest, never silent): if the durable counter cannot
 * be reached, requests are still bounded by the per-isolate window L1 and the
 * failure is logged — the deployment degrades to exactly the pre-Phase-G
 * behavior, never to an unlimited state, and never locks legitimate users
 * out because of an infrastructure hiccup. Since the Issue #1 RCA the
 * contract also holds against HANGS, not just throws: the durable attempt is
 * raced against DURABLE_LIMIT_TIMEOUT_MS, so a stalled Turso route degrades
 * to L1 in bounded time instead of hanging the request until the Workers
 * runtime cancels it as "hung" (the mechanism behind the paired 500s).
 */

import { db } from "@/lib/db";
import { DURABLE_LIMIT_TIMEOUT_MS, withTimeout } from "@/lib/db-timeout";

interface Window {
  timestamps: number[];
}

const globalForLimiter = globalThis as unknown as {
  __focusosRateWindows?: Map<string, Window>;
};

const windows: Map<string, Window> =
  globalForLimiter.__focusosRateWindows ?? (globalForLimiter.__focusosRateWindows = new Map());

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

/** L1 — per-isolate sliding window (unchanged behavior). */
export function checkRateLimit(key: string, max: number, windowMs: number): RateLimitResult {
  const now = Date.now();
  const win = windows.get(key) ?? { timestamps: [] };
  win.timestamps = win.timestamps.filter((t) => now - t < windowMs);
  if (win.timestamps.length >= max) {
    const oldest = win.timestamps[0]!;
    windows.set(key, win);
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds: Math.max(1, Math.ceil((windowMs - (now - oldest)) / 1000)),
    };
  }
  win.timestamps.push(now);
  windows.set(key, win);
  // Opportunistic pruning to bound memory
  if (windows.size > 5000) {
    for (const [k, w] of windows) {
      if (w.timestamps.every((t) => now - t >= windowMs)) windows.delete(k);
    }
  }
  return { allowed: true, remaining: max - win.timestamps.length, retryAfterSeconds: 0 };
}

/**
 * L2 — durable fixed-window counter shared across isolates.
 *
 * Implementation note (Phase G, corrected): the first cut used one raw
 * `INSERT … ON CONFLICT … RETURNING` via Prisma $queryRaw. That statement
 * never came back through the web (fetch) libsql adapter against remote
 * Turso — every call threw and the degradation path silently kept production
 * on L1 only (verified live: zero 429s across 30+ attempts over an existing
 * table). The counter is now built exclusively from the typed Prisma CRUD
 * primitives every other endpoint already uses successfully in production:
 *
 *   1. updateMany({ key, windowStart }, count+1) — bumps the live bucket;
 *   2. zero rows bumped → upsert() creates the bucket or resets a stale one;
 *   3. findUnique() — the authoritative count (concurrent isolates may have
 *      bumped further; reading slightly high fails safe — stricter, never
 *      looser).
 *
 * `windowStart` is stored in SECONDS, not epoch-milliseconds: the
 * Prisma/libsql parameter binding turns large JS numbers (epoch-ms ≈ 1.8e12)
 * into REAL, which the INTEGER column rejects — the raw-SQL first cut died
 * on exactly this remotely while passing locally. Seconds stay < 2^31 until
 * 2038 and bind as INTEGER on every path. Consequently `windowMs` MUST be a
 * multiple of 1000 — enforced with an explicit error, never silently.
 *
 * A small circuit breaker (3 consecutive failures → 60s cooldown) stops the
 * hot path from hammering a broken DB route; enforceRateLimit's catch then
 * degrades to L1 as designed.
 */

const BREAKER_THRESHOLD = 3;
const BREAKER_COOLDOWN_MS = 60_000;

const globalForBreaker = globalThis as unknown as {
  __focusosDurableBreaker?: { failures: number; openUntil: number };
};

const breaker: { failures: number; openUntil: number } =
  globalForBreaker.__focusosDurableBreaker ??
  (globalForBreaker.__focusosDurableBreaker = { failures: 0, openUntil: 0 });

export async function checkRateLimitDurable(
  key: string,
  max: number,
  windowMs: number
): Promise<RateLimitResult> {
  if (Date.now() < breaker.openUntil) {
    throw new Error("durable rate-limit counter: circuit open (cooling down)");
  }
  try {
    // Bounded wait — a stall degrades to L1 via the catch below instead of
    // hanging until the runtime's hang-cancellation (Issue #1 pairing).
    const result = await withTimeout(
      durableIncrement(key, max, windowMs),
      DURABLE_LIMIT_TIMEOUT_MS,
      "durable rate-limit counter"
    );
    breaker.failures = 0;
    return result;
  } catch (error) {
    breaker.failures += 1;
    if (breaker.failures >= BREAKER_THRESHOLD) {
      breaker.openUntil = Date.now() + BREAKER_COOLDOWN_MS;
    }
    throw error;
  }
}

async function durableIncrement(
  key: string,
  max: number,
  windowMs: number
): Promise<RateLimitResult> {
  if (windowMs % 1000 !== 0) {
    throw new Error(
      "durable rate-limit counter: windowMs must be a multiple of 1000 (windowStart is stored in seconds)"
    );
  }
  const now = Date.now();
  // Seconds, not ms — see the binding note above. Integer by construction.
  const windowStart = Math.floor(now / windowMs) * (windowMs / 1000);
  const bumped = await db.rateLimitWindow.updateMany({
    where: { key, windowStart },
    data: { count: { increment: 1 } },
  });
  if (bumped.count === 0) {
    // No live bucket for this window: create it, or reset a stale bucket
    // left over from an older window (the row is keyed by `${name}:${ip}`).
    await db.rateLimitWindow.upsert({
      where: { key },
      create: { key, windowStart, count: 1 },
      update: { windowStart, count: 1 },
    });
  }
  const row = await db.rateLimitWindow.findUnique({
    where: { key },
    select: { windowStart: true, count: true },
  });
  const count = row && row.windowStart === windowStart ? row.count : 1;
  if (count > max) {
    const windowEndMs = (windowStart + windowMs / 1000) * 1000;
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds: Math.max(1, Math.ceil((windowEndMs - now) / 1000)),
    };
  }
  return { allowed: true, remaining: Math.max(0, max - count), retryAfterSeconds: 0 };
}

/**
 * Combined gate used by every rate-limited endpoint. `durableImpl` is a
 * parameter (defaulted, never mocked inside the product path) so integration
 * tests can exercise the degradation contract with a throwing stub.
 */
export async function enforceRateLimit(
  key: string,
  max: number,
  windowMs: number,
  durableImpl: (
    key: string,
    max: number,
    windowMs: number
  ) => Promise<RateLimitResult> = checkRateLimitDurable
): Promise<RateLimitResult> {
  const local = checkRateLimit(key, max, windowMs);
  if (!local.allowed) return local;
  try {
    return await durableImpl(key, max, windowMs);
  } catch (error) {
    console.error("[rate-limit] durable counter unreachable — per-isolate window applied:", error);
    return local;
  }
}
