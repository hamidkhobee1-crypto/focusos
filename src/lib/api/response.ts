/**
 * Standard API envelope + route wrapper.
 * Every endpoint: validates origin for mutations, optional auth, optional rate
 * limit, Zod-mapped validation errors, and a stable error shape:
 *   { ok: false, error: { code, message, details? } }
 */

import { NextResponse, type NextRequest } from "next/server";
import { ZodError } from "zod";
import { ApiError } from "@/lib/api/api-error";
import { enforceRateLimit, type RateLimitResult } from "@/lib/api/rate-limit";
import { assertSameOrigin, clientIp } from "@/lib/api/origin";
import { getSessionUser, type SessionUser } from "@/lib/auth/guards";
import { DbTimeoutError } from "@/lib/db-timeout";

export { ApiError };

export function jsonOk<T>(data: T, init?: ResponseInit): NextResponse {
  return NextResponse.json({ ok: true, data }, init);
}

export function jsonError(
  status: number,
  code: string,
  message: string,
  details?: unknown,
  headers?: Record<string, string>
): NextResponse {
  return NextResponse.json(
    { ok: false, error: { code, message, ...(details !== undefined ? { details } : {}) } },
    { status, headers }
  );
}

export interface WithApiOptions {
  auth?: boolean;
  /** IP-scoped gate (applied before auth). */
  rateLimit?: {
    max: number;
    windowMs: number;
    key: string;
    /**
     * Optional USER-scoped gate (hardening wave) — applied after auth
     * resolves, keyed by the session user id. Closes the shared-IP gap:
     * NAT/office users no longer drain each other's budget, and an
     * authenticated abuser gets their own ceiling regardless of IP rotation.
     * Keep user limits ≥ the IP limit so a single legitimate user is never
     * blocked by their own bucket.
     */
    user?: { max: number; windowMs: number };
  };
}

/**
 * Standard rate-limit response headers (hardening wave): the limiter already
 * computed remaining/retryAfter — they were simply dropped before, leaving
 * clients no honest signal of when to retry. Retry-After follows RFC 7231
 * (seconds); X-RateLimit-Reset is the epoch second at which the window rolls.
 */
function rateLimitHeaders(key: string, max: number, res: RateLimitResult): Record<string, string> {
  const headers: Record<string, string> = {
    "X-RateLimit-Limit": String(max),
    "X-RateLimit-Remaining": String(res.remaining),
    "X-RateLimit-Reset": String(Math.floor(Date.now() / 1000) + Math.max(0, res.retryAfterSeconds)),
  };
  if (!res.allowed) headers["Retry-After"] = String(Math.max(1, res.retryAfterSeconds));
  return headers;
}

type HandlerArgs<P> = { req: NextRequest; params: P; user: SessionUser | null };

export function withApi<P = Record<string, string>>(
  opts: WithApiOptions,
  handler: (args: HandlerArgs<P>) => Promise<NextResponse> | NextResponse
) {
  return async (
    req: NextRequest,
    ctx?: { params: Promise<Record<string, string>> }
  ): Promise<NextResponse> => {
    try {
      // CSRF protection: mutations must come from the same origin.
      if (!["GET", "HEAD", "OPTIONS"].includes(req.method)) {
        assertSameOrigin(req);
      }
      if (opts.rateLimit) {
        const ip = clientIp(req);
        // Phase G: L1 in-memory fast path + L2 durable Turso counter — the
        // limit is now uniform across runtime isolates (Phase F finding).
        const res = await enforceRateLimit(
          `${opts.rateLimit.key}:${ip}`,
          opts.rateLimit.max,
          opts.rateLimit.windowMs
        );
        if (!res.allowed) {
          return jsonError(
            429,
            "RATE_LIMITED",
            "تعداد درخواست‌ها بیش از حد مجاز است. کمی بعد تلاش کنید.",
            undefined,
            rateLimitHeaders(`${opts.rateLimit.key}:${ip}`, opts.rateLimit.max, res)
          );
        }
      }
      let user: SessionUser | null = null;
      if (opts.auth) {
        user = await getSessionUser();
        if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
      }
      // Hardening wave — the USER-scoped gate runs AFTER auth resolution.
      // Fail-closed on identity: no user, no user bucket.
      if (opts.rateLimit?.user && user) {
        const userKey = `${opts.rateLimit.key}:user:${user.id}`;
        const res = await enforceRateLimit(userKey, opts.rateLimit.user.max, opts.rateLimit.user.windowMs);
        if (!res.allowed) {
          return jsonError(
            429,
            "RATE_LIMITED",
            "سهمیهٔ کاربری شما برای این عملیات پر شده است. کمی بعد تلاش کنید.",
            undefined,
            rateLimitHeaders(userKey, opts.rateLimit.user.max, res)
          );
        }
      }
      const params = (ctx?.params ? await ctx.params : {}) as P;
      return await handler({ req, params, user });
    } catch (error) {
      if (error instanceof ApiError) {
        return jsonError(error.status, error.code, error.message, error.details);
      }
      if (error instanceof ZodError) {
        return jsonError(400, "VALIDATION_ERROR", "ورودی نامعتبر است.", error.issues);
      }
      // Decision #29: a bounded DB wait that expired is an INFRASTRUCTURE blip
      // (known Turso substrate behaviour since Issue #1), not a code bug —
      // answer an honest retryable 503 instead of a misleading 500. Production
      // smoke (2026-12-07) showed these arrive as rare one-offs under burst
      // traffic and vanish on the immediate retry.
      if (error instanceof DbTimeoutError) {
        console.error("[api] db timeout:", error.timedOutOperation);
        return jsonError(
          503,
          "DB_TIMEOUT",
          "پایگاه داده موقتاً پاسخگو نیست؛ چند لحظه بعد دوباره تلاش کنید."
        );
      }
      console.error("[api] unhandled error:", error);
      return jsonError(500, "INTERNAL_ERROR", "خطای غیرمنتظره در سرور رخ داد.");
    }
  };
}
