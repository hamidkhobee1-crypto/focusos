// POST /api/auth/password/reset — consume a one-time reset token, set the
// new password, revoke every old session, auto-login THIS client.
//
// Wave 0.28.0. The token arrives raw (from the email link or the in-app
// recovery-code path); it is SHA-256 hashed and matched against the stored
// hash — the raw value is never persisted anywhere. Consumption is ATOMIC:
// the updateMany WHERE re-states every validity condition (same token,
// never used, not expired), so garbage, expired links and replay races all
// land on the SAME honest 400 CODE_INVALID instead of a misleading 500.
//
// On success the user's passwordHash is replaced and sessionVersion is
// INCREMENTED — every cookie signed before this moment (every other
// device) stops verifying server-side, which is the entire security point
// of resetting a forgotten password. The requesting client is kept signed
// in with a fresh cookie signed at the NEW version (auto-login, same UX
// contract as the settings password-change card).
//
// Outstanding tokens of the same account are cleaned up after a successful
// reset: a password that changed retires every other pending link.
//
// Rate limit: 10 / 15 min per IP — wider than forgot because a mistyped
// password rewrite must not lock the legit user out mid-flow.

import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { clientIp } from "@/lib/api/origin";
import { hashPassword } from "@/lib/auth/password";
import { hashResetToken } from "@/lib/auth/recovery";
import { signSession, sessionCookieOptions } from "@/lib/auth/session";
import { env } from "@/lib/env";
import { resetPasswordSchema } from "@/lib/validation/schemas";
import { writeAudit } from "@/lib/audit";
import { db } from "@/lib/db";

export const POST = withApi(
  { rateLimit: { key: "auth:password-reset", max: 10, windowMs: 900_000 } },
  async ({ req }) => {
    const body = resetPasswordSchema.parse(await req.json());
    const ip = clientIp(req);
    const tokenHash = await hashResetToken(body.token);
    const row = await db.passwordResetToken.findUnique({
      where: { tokenHash },
      select: { id: true, userId: true },
    });
    if (!row) {
      await writeAudit({
        userId: null,
        action: "auth.password_reset_failed",
        meta: { reason: "unknown_token" },
        ip,
      });
      throw new ApiError(400, "CODE_INVALID", "لینک بازیابی معتبر نیست — از صفحهٔ «فراموشی گذرواژه» دوباره شروع کنید.");
    }
    // Atomic consume — validity conditions restated in the WHERE; a replay
    // or an expired link loses the update and answers the honest 400.
    const consumed = await db.passwordResetToken.updateMany({
      where: { id: row.id, tokenHash, usedAt: null, expiresAt: { gt: new Date() } },
      data: { usedAt: new Date() },
    });
    if (consumed.count === 0) {
      await writeAudit({
        userId: row.userId,
        action: "auth.password_reset_failed",
        entity: "User",
        entityId: row.userId,
        meta: { reason: "expired_or_replayed" },
        ip,
      });
      throw new ApiError(400, "CODE_INVALID", "این لینک بازیابی منقضی یا قبلاً استفاده شده است — از صفحهٔ «فراموشی گذرواژه» دوباره شروع کنید.");
    }
    // Session revocation IS the security payoff of a reset: increment the
    // stored version so every pre-reset cookie dies server-side.
    const updated = await db.user.update({
      where: { id: row.userId },
      data: {
        passwordHash: await hashPassword(body.password),
        sessionVersion: { increment: 1 },
      },
      select: { id: true, sessionVersion: true },
    });
    // Retire every OTHER outstanding token of this account — a changed
    // password must not leave live recovery links behind.
    await db.passwordResetToken.deleteMany({
      where: { userId: updated.id, usedAt: null },
    });
    await writeAudit({
      userId: updated.id,
      action: "auth.password_reset_completed",
      entity: "User",
      entityId: updated.id,
      meta: { otherSessionsRevoked: true },
      ip,
    });
    const res = jsonOk({ reset: true, autoLogin: true });
    res.cookies.set(
      env.focus.cookieName,
      await signSession(updated.id, updated.sessionVersion),
      sessionCookieOptions()
    );
    return res;
  }
);
