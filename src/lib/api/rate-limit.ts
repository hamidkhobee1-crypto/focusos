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
 * out because of an infrastructure hiccup.
 */

import { db } from "@/lib/db";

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
 * One atomic statement: inserts the bucket or, on conflict, increments the
 * count when the row already covers the current window, otherwise resets the
 * bucket to the new window. RETURNING gives the authoritative new count.
 */
export async function checkRateLimitDurable(
  key: string,
  max: number,
  windowMs: number
): Promise<RateLimitResult> {
  const now = Date.now();
  const windowStart = Math.floor(now / windowMs) * windowMs;
  const rows = await db.$queryRaw<{ count: number }[]>`
    INSERT INTO "RateLimitWindow" ("key", "windowStart", "count", "updatedAt")
    VALUES (${key}, ${windowStart}, 1, ${new Date(now)})
    ON CONFLICT("key") DO UPDATE SET
      "count" = CASE WHEN "RateLimitWindow"."windowStart" = ${windowStart}
                     THEN "RateLimitWindow"."count" + 1 ELSE 1 END,
      "windowStart" = ${windowStart},
      "updatedAt" = ${new Date(now)}
    RETURNING "count"`;
  const count = Number(rows[0]?.count ?? 1);
  if (count > max) {
    const windowEnd = windowStart + windowMs;
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds: Math.max(1, Math.ceil((windowEnd - now) / 1000)),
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
