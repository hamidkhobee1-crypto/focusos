/**
 * Origin validation (defense-in-depth against CSRF) and client IP extraction.
 * Browsers also enforce SameSite=Lax cookies; this adds a server-side check.
 *
 * Origin is matched against a set of TRUSTED hosts built ONLY from sources
 * the deployment controls:
 *   - `Host` request header (rewritten by proxies to an internal address —
 *     still trusted, because it is always the address the edge actually
 *     routed the request to);
 *   - hosts of explicitly declared public origins: APP_URL and
 *     TRUSTED_ORIGINS (comma-separated) — the deployment's authoritative
 *     public addresses.
 *
 * X-Forwarded-Host is deliberately NOT trusted (security audit fix):
 * unlike Host, it is a client-controllable header on every hop that does
 * not strip it. Trusting it let an attacker present Origin: https://evil.com
 * together with X-Forwarded-Host: evil.com and pass the CSRF gate against
 * any cookie-bearing victim. The deployment's real public hosts are declared
 * in APP_URL / TRUSTED_ORIGINS — declared config, never request headers.
 *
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
  // NOTE: X-Forwarded-Host is intentionally absent — see the module docs.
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
