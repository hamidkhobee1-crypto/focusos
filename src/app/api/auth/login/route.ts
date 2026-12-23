// POST /api/auth/login — verify credentials, set the session cookie.
//
// Hardening wave 0.27.0 — TWO brute-force layers, honestly different:
//  - OUTER: the withApi per-IP limiter (10 / 15 min per IP) — stops bulk spam
//    from one address, can never stop a distributed spray;
//  - INNER (the real ceiling): a PER-ACCOUNT ceiling derived from the audit
//    trail itself — the failed login is the one event that must leave a
//    trail, so the trail IS the counter (exact, durable, per-user; a NAT-
//    shared office never collides with anyone else). 10 failures inside the
//    rolling window lock the account for the remainder of that window — even
//    a CORRECT password answers 429 until it expires (a lock that waved
//    correct credentials through would make the whole defense pointless).
//    Blocked attempts are audited as `auth.login_locked` — deliberately NOT
//    counted as failures, so the lock cannot perpetually renew itself.
//
// Timing equalization: an unknown email verifies against a fixed decoy hash
// at the same PBKDF2 cost, so "no such user" and "wrong password" are no
// longer distinguishable by latency.

import { ApiError, jsonError, jsonOk, withApi } from "@/lib/api/response";
import { clientIp } from "@/lib/api/origin";
import {
  DUMMY_VERIFY_HASH,
  needsHashUpgrade,
  upgradePasswordHash,
  verifyPassword,
} from "@/lib/auth/password";
import { signSession, sessionCookieOptions } from "@/lib/auth/session";
import { env } from "@/lib/env";
import { loginSchema } from "@/lib/validation/schemas";
import { writeAudit } from "@/lib/audit";
import { db } from "@/lib/db";

/** Per-account brute-force ceiling: 10 failed attempts inside a rolling 15 min. */
const LOGIN_MAX_FAILURES = 10;
const LOGIN_LOCK_WINDOW_MS = 900_000;

export const POST = withApi(
  { rateLimit: { key: "auth:login", max: 10, windowMs: LOGIN_LOCK_WINDOW_MS } },
  async ({ req }) => {
    const body = loginSchema.parse(await req.json());
    const ip = clientIp(req);
    const user = await db.user.findUnique({ where: { email: body.email } });
    if (!user) {
      // Timing-equalized failure: the SAME PBKDF2 cost runs for an unknown
      // email as for a wrong password, closing the latency oracle. No
      // per-account state exists to touch, so no lock counter is incremented.
      await verifyPassword(body.password, DUMMY_VERIFY_HASH);
      await writeAudit({
        userId: null,
        action: "auth.login_failed",
        entity: "User",
        meta: { email: body.email },
        ip,
      });
      throw new ApiError(401, "INVALID_CREDENTIALS", "ایمیل یا گذرواژه نادرست است.");
    }
    // Per-account ceiling read from the audit trail (the wipe-all-data
    // pattern): only auth.login_failed rows count — auth.login_locked rows
    // are the record OF the lock, never fuel for a new one.
    const windowStart = new Date(Date.now() - LOGIN_LOCK_WINDOW_MS);
    const recentFailures = await db.auditLog.count({
      where: {
        userId: user.id,
        action: "auth.login_failed",
        createdAt: { gte: windowStart },
      },
    });
    if (recentFailures >= LOGIN_MAX_FAILURES) {
      const oldest = await db.auditLog.findFirst({
        where: { userId: user.id, action: "auth.login_failed", createdAt: { gte: windowStart } },
        orderBy: { createdAt: "asc" },
        select: { createdAt: true },
      });
      const retryAfterSeconds = oldest
        ? Math.max(1, Math.ceil((oldest.createdAt.getTime() + LOGIN_LOCK_WINDOW_MS - Date.now()) / 1000))
        : 60;
      await writeAudit({
        userId: user.id,
        action: "auth.login_locked",
        entity: "User",
        entityId: user.id,
        meta: { recentFailures, retryAfterSeconds },
        ip,
      });
      return jsonError(
        429,
        "ACCOUNT_LOCKED",
        "به‌دلیل تلاش‌های ناموفق مکرر، این حساب موقتاً قفل شده است. کمی بعد تلاش کنید.",
        { retryAfterSeconds },
        { "Retry-After": String(retryAfterSeconds) }
      );
    }
    if (!(await verifyPassword(body.password, user.passwordHash))) {
      await writeAudit({
        userId: user.id,
        action: "auth.login_failed",
        entity: "User",
        entityId: user.id,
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
