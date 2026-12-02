// POST /api/auth/register — create user with settings and set the session cookie.

import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { clientIp } from "@/lib/api/origin";
import { hashPassword } from "@/lib/auth/password";
import { signSession, sessionCookieOptions } from "@/lib/auth/session";
import { env } from "@/lib/env";
import { registerSchema } from "@/lib/validation/schemas";
import { writeAudit } from "@/lib/audit";
import { db } from "@/lib/db";

export const POST = withApi(
  { rateLimit: { key: "auth:register", max: 5, windowMs: 3600000 } },
  async ({ req }) => {
    const body = registerSchema.parse(await req.json());
    const existing = await db.user.findUnique({ where: { email: body.email }, select: { id: true } });
    if (existing) throw new ApiError(409, "EMAIL_TAKEN", "این ایمیل قبلاً ثبت شده است.");
    const passwordHash = await hashPassword(body.password);
    const user = await db.user.create({
      data: { name: body.name, email: body.email, passwordHash, settings: { create: {} } },
    });
    const ip = clientIp(req);
    await writeAudit({ userId: user.id, action: "auth.registered", entity: "User", entityId: user.id, ip });
    const res = jsonOk({ user: { id: user.id, email: user.email, name: user.name } });
    res.cookies.set(
      env.focus.cookieName,
      await signSession(user.id, user.sessionVersion),
      sessionCookieOptions()
    );
    return res;
  }
);
