/**
 * Standard API envelope + route wrapper.
 * Every endpoint: validates origin for mutations, optional auth, optional rate
 * limit, Zod-mapped validation errors, and a stable error shape:
 *   { ok: false, error: { code, message, details? } }
 */

import { NextResponse, type NextRequest } from "next/server";
import { ZodError } from "zod";
import { ApiError } from "@/lib/api/api-error";
import { enforceRateLimit } from "@/lib/api/rate-limit";
import { assertSameOrigin, clientIp } from "@/lib/api/origin";
import { getSessionUser, type SessionUser } from "@/lib/auth/guards";
import { DbTimeoutError } from "@/lib/db-timeout";

export { ApiError };

export function jsonOk<T>(data: T, init?: ResponseInit): NextResponse {
  return NextResponse.json({ ok: true, data }, init);
}

/**
 * `headers` (hardening wave 0.27.0): standard response headers can now travel
 * with an error — the rate limiter's already-computed `retryAfterSeconds` no
 * longer dies as dead data; every 429 carries the RFC-standard `Retry-After`
 * header so honest clients (and the app's own fetch layer) can back off by
 * the REAL number instead of guessing.
 */
export function jsonError(
  status: number,
  code: string,
  message: string,
  details?: unknown,
  headers?: Record<string, string>
): NextResponse {
  return NextResponse.json(
    { ok: false, error: { code, message, ...(details !== undefined ? { details } : {}) } },
    { status, ...(headers ? { headers } : {}) }
  );
}

export interface WithApiOptions {
  auth?: boolean;
  rateLimit?: { max: number; windowMs: number; key: string };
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
      let user: SessionUser | null = null;
      if (opts.auth) {
        // Resolved BEFORE the limiter so authenticated requests can be
        // limited per USER (below). Anonymous callers never reach a DB read
        // here: getSessionUser fails on the cookie signature alone.
        user = await getSessionUser();
      }
      if (opts.rateLimit) {
        // Independent per-identity policies (security audit fix): on
        // authenticated routes the USER is the primary key — a shared
        // office/NAT IP must not let one user exhaust another's budget,
        // and per-user budgets stay uniform across the user's own devices.
        // Unauthenticated routes (and anonymous hits on auth routes) keep
        // the IP key — CF-Connecting-IP, fallback XFF (see origin.ts).
        const identity = user ? `user:${user.id}` : `ip:${clientIp(req)}`;
        // Phase G: L1 in-memory fast path + L2 durable Turso counter — the
        // limit is now uniform across runtime isolates (Phase F finding).
        const res = await enforceRateLimit(
          `${opts.rateLimit.key}:${identity}`,
          opts.rateLimit.max,
          opts.rateLimit.windowMs
        );
        if (!res.allowed) {
          // Hardening wave 0.27.0: the standard Retry-After header travels
          // with the 429 — both limiter layers already compute the exact
          // seconds (L1 oldest-timestamp, L2 window end); emitting it costs
          // nothing and turns a guess-and-retry into an honest back-off.
          return jsonError(
            429,
            "RATE_LIMITED",
            "تعداد درخواست‌ها بیش از حد مجاز است. کمی بعد تلاش کنید.",
            { retryAfterSeconds: res.retryAfterSeconds },
            { "Retry-After": String(res.retryAfterSeconds) }
          );
        }
      }
      if (opts.auth) {
        if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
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
