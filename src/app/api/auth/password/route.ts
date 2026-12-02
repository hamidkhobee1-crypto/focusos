// POST /api/auth/password — change password after verifying the current one.

import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { clientIp } from "@/lib/api/origin";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import { changePasswordSchema } from "@/lib/validation/schemas";
import { signSession, sessionCookieOptions } from "@/lib/auth/session";
import { env } from "@/lib/env";
import { writeAudit } from "@/lib/audit";
import { db } from "@/lib/db";

export const POST = withApi(
  { auth: true, rateLimit: { key: "auth:password", max: 5, windowMs: 900000 } },
  async ({ req, user }) => {
    if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
    const body = changePasswordSchema.parse(await req.json());
    const dbUser = await db.user.findUnique({
      where: { id: user.id },
      select: { id: true, passwordHash: true },
    });
    if (!dbUser || !(await verifyPassword(body.currentPassword, dbUser.passwordHash))) {
      throw new ApiError(400, "WRONG_PASSWORD", "گذرواژه فعلی نادرست است.");
    }
    // Phase E: bump sessionVersion so every previously signed cookie (every
    // other device) stops verifying server-side. The current client is kept
    // signed in by re-issuing a fresh cookie with the new version — same UX
    // as before, minus the stale-session security hole.
    const updated = await db.user.update({
      where: { id: user.id },
      data: {
        passwordHash: await hashPassword(body.newPassword),
        sessionVersion: { increment: 1 },
      },
      select: { id: true, sessionVersion: true },
    });
    await writeAudit({
      userId: user.id,
      action: "auth.password_changed",
      entity: "User",
      entityId: user.id,
      meta: { otherSessionsRevoked: true },
      ip: clientIp(req),
    });
    const res = jsonOk({ changed: true, otherSessionsRevoked: true });
    res.cookies.set(
      env.focus.cookieName,
      await signSession(updated.id, updated.sessionVersion),
      sessionCookieOptions()
    );
    return res;
  }
);
