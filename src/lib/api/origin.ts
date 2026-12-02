/**
 * Origin validation (defense-in-depth against CSRF) and client IP extraction.
 * Browsers also enforce SameSite=Lax cookies; this adds a server-side check.
 *
 * Behind reverse proxies / serverless gateways / preview tunnels the Host
 * header is rewritten to an internal address, so Origin is matched against a
 * set of TRUSTED hosts instead of a single Host header:
 *   - `Host` request header
 *   - `X-Forwarded-Host` (first hop) when the front proxy sets it
 *   - hosts of explicitly declared public origins: APP_URL and TRUSTED_ORIGINS
 *     (comma-separated) — the deployment's authoritative public addresses.
 * The core logic is framework-free so unit tests can run in plain Node.
 */

import type { NextRequest } from "next/server";
import { ApiError } from "@/lib/api/api-error";

function hostOf(url: string): string | null {
  try {
    return new URL(url).host;
  } catch {
    return null;
  }
}

export interface OriginContext {
  host?: string | null;
  xForwardedHost?: string | null;
  appUrl?: string | null;
  trustedOrigins?: string | null;
}

/** Compute the set of host values a same-origin request may present. */
export function trustedHostSet(ctx: OriginContext): Set<string> {
  const hosts = new Set<string>();
  const add = (value: string | null | undefined): void => {
    const trimmed = value?.trim();
    if (trimmed) hosts.add(trimmed);
  };
  add(ctx.host);
  // First hop in a comma-separated X-Forwarded-Host chain is the outer proxy.
  const fwdHost = ctx.xForwardedHost?.split(",")[0]?.trim();
  add(fwdHost);
  add(ctx.appUrl ? hostOf(ctx.appUrl) : null);
  for (const entry of ctx.trustedOrigins?.split(",") ?? []) {
    add(hostOf(entry.trim()));
  }
  return hosts;
}

export function assertSameOrigin(req: NextRequest): void {
  const origin = req.headers.get("origin");
  if (!origin) return; // non-browser client (curl/scripts) — cookie policy still applies
  const originHost = hostOf(origin);
  if (!originHost) {
    throw new ApiError(403, "ORIGIN_INVALID", "هدر Origin نامعتبر است.");
  }
  const trusted = trustedHostSet({
    host: req.headers.get("host"),
    xForwardedHost: req.headers.get("x-forwarded-host"),
    appUrl: process.env.APP_URL,
    trustedOrigins: process.env.TRUSTED_ORIGINS,
  });
  if (trusted.size === 0 || !trusted.has(originHost)) {
    throw new ApiError(403, "ORIGIN_MISMATCH", "درخواست از مبدأ غیرمجاز رد شد.");
  }
}

export function clientIp(req: NextRequest): string {
  // Phase G hardening: CF-Connecting-IP is set BY Cloudflare to the real
  // connecting client address and cannot be spoofed by the client. XFF, by
  // contrast, is client-controllable (and varies per request behind the
  // edge) — trusting it first both defeated the durable rate limiter's
  // bucketing (live-proven: fixed XFF enforced exactly at max, variable XFF
  // never reached it) and let an attacker rotate the header to bypass every
  // IP-based control. XFF remains the fallback for non-Cloudflare hosts
  // (local dev, tunnels) where CF-Connecting-IP does not exist.
  const cf = req.headers.get("cf-connecting-ip");
  if (cf) return cf.trim();
  const fwd = req.headers.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0]!.trim();
  return "local";
}
