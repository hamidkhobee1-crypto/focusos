/**
 * Server-side session reader/require helpers used by API routes and server components.
 */

import { cookies } from "next/headers";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { isSessionVersionUsable, verifySession } from "@/lib/auth/session";
import { ApiError } from "@/lib/api/api-error";

export interface SessionUser {
  id: string;
  email: string;
  name: string;
  // Decision #39 — profile picture data-URL (null = no picture, UI falls
  // back to the initial-letter avatar). Additive: every existing consumer
  // keeps working.
  avatar: string | null;
}

export async function getSessionUser(): Promise<SessionUser | null> {
  const store = await cookies();
  const token = store.get(env.focus.cookieName)?.value;
  const payload = await verifySession(token);
  if (!payload) return null;
  const user = await db.user.findUnique({
    where: { id: payload.uid },
    select: { id: true, email: true, name: true, sessionVersion: true, avatar: true },
  });
  if (!user) return null;
  // Phase E: a cookie signed before the latest password change no longer
  // verifies (same DB query, one extra selected column — no extra round-trip).
  if (!isSessionVersionUsable(payload.ver, user.sessionVersion)) return null;
  return { id: user.id, email: user.email, name: user.name, avatar: user.avatar };
}

export async function requireUser(): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
  return user;
}
