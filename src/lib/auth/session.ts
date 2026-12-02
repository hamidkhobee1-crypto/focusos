/**
 * Stateless, HMAC-signed session cookies (HttpOnly / SameSite=Lax / Secure in
 * production, 7-day expiry). Signed with AUTH_SECRET via WebCrypto HMAC-SHA256
 * so it works on Node, Bun and Cloudflare Workers.
 *
 * Phase E — session revocation: the payload carries `ver`, the user's
 * sessionVersion at sign time. A password change increments the stored
 * version, so every cookie signed before it stops verifying server-side
 * (getSessionUser). Cookies signed before this feature carry no `ver` and
 * are treated as version 0 — matching every user until their first password
 * change, so the rollout itself logs nobody out.
 */

import { env, authSecret } from "@/lib/env";

const encoder = new TextEncoder();

export interface SessionPayload {
  uid: string;
  iat: number;
  exp: number;
  /** User.sessionVersion at sign time; absent in pre-Phase-E cookies. */
  ver?: number;
}

function base64UrlEncode(input: Uint8Array | string): string {
  const binary =
    typeof input === "string" ? input : Array.from(input, (b) => String.fromCharCode(b)).join("");
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function base64UrlDecode(value: string): string {
  const padded = value.replace(/-/g, "+").replace(/_/g, "/");
  return atob(padded + "=".repeat((4 - (padded.length % 4)) % 4));
}

async function hmac(data: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(authSecret()),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await crypto.subtle.sign("HMAC", key, encoder.encode(data));
  return base64UrlEncode(new Uint8Array(sig));
}

export async function signSession(userId: string, sessionVersion = 0): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const payload: SessionPayload = {
    uid: userId,
    iat: now,
    exp: now + env.focus.sessionMaxAgeSeconds,
    ver: sessionVersion,
  };
  const body = base64UrlEncode(JSON.stringify(payload));
  const sig = await hmac(body);
  return `${body}.${sig}`;
}

export async function verifySession(
  token: string | undefined | null
): Promise<SessionPayload | null> {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [body, sig] = parts as [string, string];
  let expected: string;
  try {
    expected = await hmac(body);
  } catch {
    return null;
  }
  if (sig.length !== expected.length) return null;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ sig.charCodeAt(i);
  if (diff !== 0) return null;
  try {
    const payload = JSON.parse(base64UrlDecode(body)) as SessionPayload;
    if (typeof payload.uid !== "string" || typeof payload.exp !== "number") return null;
    if (payload.exp < Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch {
    return null;
  }
}

/**
 * Pure compatibility rule: a session is usable only when its signed version
 * equals the user's current one. Pre-Phase-E cookies (no `ver`) count as 0.
 */
export function isSessionVersionUsable(
  payloadVer: number | undefined,
  userSessionVersion: number
): boolean {
  return (payloadVer ?? 0) === userSessionVersion;
}

export function sessionCookieOptions() {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: env.isProd,
    path: "/",
    maxAge: env.focus.sessionMaxAgeSeconds,
  };
}
