// POST /api/auth/login — verify credentials, set the session cookie.

import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { clientIp } from "@/lib/api/origin";
import { needsHashUpgrade, upgradePasswordHash, verifyPassword } from "@/lib/auth/password";
import { signSession, sessionCookieOptions } from "@/lib/auth/session";
import { env } from "@/lib/env";
import { loginSchema } from "@/lib/validation/schemas";
import { writeAudit } from "@/lib/audit";
import { db } from "@/lib/db";

export const POST = withApi(
  { rateLimit: { key: "auth:login", max: 10, windowMs: 900000 } },
  async ({ req }) => {
    const body = loginSchema.parse(await req.json());
    const ip = clientIp(req);
    const user = await db.user.findUnique({ where: { email: body.email } });
    if (!user || !(await verifyPassword(body.password, user.passwordHash))) {
      await writeAudit({
        userId: user?.id ?? null,
        action: "auth.login_failed",
        entity: "User",
        entityId: user?.id,
        meta: { email: body.email },
        ip,
      });
      throw new ApiError(401, "INVALID_CREDENTIALS", "ایمیل یا گذرواژه نادرست است.");
    }
    // Transparent hash upgrade (security audit fix): a row stored with fewer
    // iterations than the current target (older deployment default, lower
    // platform cap) still verifies — the format is self-describing — so old
    // accounts are NEVER locked out. But every successful login re-hashes the
    // SAME verified password at the CURRENT target. Best-effort: an upgrade
    // failure must not block the login (the old row stays valid); the audit
    // row records whether it actually happened, never the password.
    let hashUpgraded = false;
    if (needsHashUpgrade(user.passwordHash)) {
      try {
        await db.user.update({
          where: { id: user.id },
          data: { passwordHash: await upgradePasswordHash(body.password) },
        });
        hashUpgraded = true;
      } catch (error) {
        console.error("[auth] password hash upgrade failed (login continues):", error);
      }
    }
    await writeAudit({ userId: user.id, action: "auth.login", entity: "User", entityId: user.id, meta: { hashUpgraded }, ip });
    const res = jsonOk({ user: { id: user.id, email: user.email, name: user.name } });
    res.cookies.set(
      env.focus.cookieName,
      await signSession(user.id, user.sessionVersion),
      sessionCookieOptions()
    );
    return res;
  }
);
