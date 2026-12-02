// POST /api/auth/login — verify credentials, set the session cookie.

import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { clientIp } from "@/lib/api/origin";
import { verifyPassword } from "@/lib/auth/password";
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
    await writeAudit({ userId: user.id, action: "auth.login", entity: "User", entityId: user.id, ip });
    const res = jsonOk({ user: { id: user.id, email: user.email, name: user.name } });
    res.cookies.set(
      env.focus.cookieName,
      await signSession(user.id, user.sessionVersion),
      sessionCookieOptions()
    );
    return res;
  }
);
