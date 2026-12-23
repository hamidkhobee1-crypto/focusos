// POST /api/auth/logout — REVOKE the session, clear the cookie, audit.
//
// Hardening wave: logout used to only clear the browser cookie while the
// signed token itself stayed valid until its 7-day expiry — a stolen cookie
// kept working after the user "logged out". The session is a stateless HMAC
// cookie, so the one server-side revocation primitive is User.sessionVersion:
// bumping it invalidates EVERY cookie signed before this instant (the same
// primitive a password change uses). Honest tradeoff, recorded here: this is
// all-device revocation — logging out on one device ends the session
// everywhere, and the user simply signs back in. The endpoint now also REQUIRES
// a session (a logout without one was an unauthenticated write path).

import { jsonOk, withApi } from "@/lib/api/response";
import { clientIp } from "@/lib/api/origin";
import { sessionCookieOptions } from "@/lib/auth/session";
import { env } from "@/lib/env";
import { writeAudit } from "@/lib/audit";
import { db } from "@/lib/db";

export const POST = withApi(
  {
    auth: true,
    rateLimit: { max: 60, windowMs: 60000, key: "auth-logout" },
  },
  async ({ req, user }) => {
    // Identity is guaranteed by auth: true (fail-closed, unlike the old
    // getSessionUser-nullable flow).
    await db.user.update({
      where: { id: user!.id },
      data: { sessionVersion: { increment: 1 } },
    });
    await writeAudit({
      userId: user!.id,
      action: "auth.logout",
      entity: "User",
      entityId: user!.id,
      meta: { revoked: true },
      ip: clientIp(req),
    });
    const res = jsonOk({ loggedOut: true });
    res.cookies.set(env.focus.cookieName, "", { ...sessionCookieOptions(), maxAge: 0 });
    return res;
  }
);
