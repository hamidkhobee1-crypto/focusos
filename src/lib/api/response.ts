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

export function jsonError(
  status: number,
  code: string,
  message: string,
  details?: unknown
): NextResponse {
  return NextResponse.json(
    { ok: false, error: { code, message, ...(details !== undefined ? { details } : {}) } },
    { status }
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
            "تعداد درخواست‌ها بیش از حد مجاز است. کمی بعد تلاش کنید."
          );
        }
      }
      let user: SessionUser | null = null;
      if (opts.auth) {
        user = await getSessionUser();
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
