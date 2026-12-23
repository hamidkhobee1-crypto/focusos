// POST /api/auth/login — verify credentials, set the session cookie.
//
// Hardening wave:
//  - per-ACCOUNT throttle: the IP gate cannot see a distributed brute force
//    that rotates IPs against ONE account; the account bucket (keyed on the
//    normalized email — loginSchema already trims + lowercases) closes it.
//    Tradeoff recorded honestly: flooding a victim's email can delay THEIR
//    login too — the far smaller evil versus unbounded distributed guessing.
//  - smooth legacy-hash upgrade: a hash stored with weaker parameters is
//    transparently re-hashed at the current target right after a successful
//    verification (old accounts ratchet up with zero user action).

import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { clientIp } from "@/lib/api/origin";
import { enforceRateLimit } from "@/lib/api/rate-limit";
import { verifyPassword, hashPassword, hashNeedsUpgrade } from "@/lib/auth/password";
import { signSession, sessionCookieOptions } from "@/lib/auth/session";
import { env } from "@/lib/env";
import { loginSchema } from "@/lib/validation/schemas";
import { writeAudit } from "@/lib/audit";
import { db } from "@/lib/db";

/** Per-account ceiling: tighter than the IP gate would be for one identity. */
const ACCOUNT_LOGIN_MAX = 10;
const ACCOUNT_LOGIN_WINDOW_MS = 900_000; // 15 minutes

export const POST = withApi(
  { rateLimit: { key: "auth:login", max: 10, windowMs: 900000 } },
  async ({ req }) => {
    const body = loginSchema.parse(await req.json());
    const ip = clientIp(req);
    // Per-account gate — normalized email is the identity, not the IP.
    const accountLimit = await enforceRateLimit(
      `auth:login:acct:${body.email}`,
      ACCOUNT_LOGIN_MAX,
      ACCOUNT_LOGIN_WINDOW_MS
    );
    if (!accountLimit.allowed) {
      throw new ApiError(429, "RATE_LIMITED", "تعداد تلاش‌های ورود برای این حساب بیش از حد مجاز است. کمی بعد تلاش کنید.");
    }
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
    // Smooth hash upgrade — only ever after the password just proved correct.
    if (hashNeedsUpgrade(user.passwordHash)) {
      const upgraded = await hashPassword(body.password);
      await db.user.update({ where: { id: user.id }, data: { passwordHash: upgraded } });
      await writeAudit({
        userId: user.id,
        action: "auth.password_hash_upgraded",
        entity: "User",
        entityId: user.id,
        ip,
      });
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
