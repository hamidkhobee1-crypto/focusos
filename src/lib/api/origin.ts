/**
 * Origin validation (defense-in-depth against CSRF) and client IP extraction.
 * Browsers also enforce SameSite=Lax cookies; this adds a server-side check.
 */

import type { NextRequest } from "next/server";
import { ApiError } from "@/lib/api/api-error";

export function assertSameOrigin(req: NextRequest): void {
  const origin = req.headers.get("origin");
  if (!origin) return; // non-browser client (curl/scripts) — cookie policy still applies
  const host = req.headers.get("host");
  if (!host) throw new ApiError(403, "ORIGIN_INVALID", "درخواست بدون هدر Host پذیرفته نمی‌شود.");
  let originHost: string;
  try {
    originHost = new URL(origin).host;
  } catch {
    throw new ApiError(403, "ORIGIN_INVALID", "هدر Origin نامعتبر است.");
  }
  if (originHost !== host) {
    throw new ApiError(403, "ORIGIN_MISMATCH", "درخواست از مبدأ غیرمجاز رد شد.");
  }
}

export function clientIp(req: NextRequest): string {
  const fwd = req.headers.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0]!.trim();
  return req.headers.get("cf-connecting-ip") ?? "local";
}
