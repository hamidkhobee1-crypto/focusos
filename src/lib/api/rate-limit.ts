/**
 * Simple in-memory sliding-window rate limiter.
 * Note (documented limitation): each runtime instance keeps its own window —
 * sufficient for a personal single-user deployment. For multi-tenant SaaS,
 * replace with a Durable Object or Turso-backed counter (interface unchanged).
 */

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
