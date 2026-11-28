/**
 * Server-side session reader/require helpers used by API routes and server components.
 */

import { cookies } from "next/headers";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { verifySession } from "@/lib/auth/session";
import { ApiError } from "@/lib/api/api-error";

export interface SessionUser {
  id: string;
  email: string;
  name: string;
}

export async function getSessionUser(): Promise<SessionUser | null> {
  const store = await cookies();
  const token = store.get(env.focus.cookieName)?.value;
  const payload = await verifySession(token);
  if (!payload) return null;
  const user = await db.user.findUnique({
    where: { id: payload.uid },
    select: { id: true, email: true, name: true },
  });
  return user ?? null;
}

export async function requireUser(): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
  return user;
}
