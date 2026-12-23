// POST /api/auth/logout — clear the session cookie, audit the logout and
// INVALIDATE every previously signed session (reconciliation wave 0.27.1-E).
//
// Before this wave the cookie was stateless and logout only cleared the
// current browser's copy — a stolen cookie stayed valid until natural expiry
// (7 days). The payload already carries `ver` (the sessionVersion at sign
// time) and getSessionUser refuses cookies whose ver is behind the stored
// version, so bumping the version HERE revokes every outstanding cookie
// across all devices. Documented trade-off (honest, standard): logout is now
// global — signing out of one device signs out every device, and the next
// sign-in re-signs with the fresh version. Idempotent: with no usable
// session there is no version to bump, only the cookie clear + audit.

import { jsonOk, withApi } from "@/lib/api/response";
import { clientIp } from "@/lib/api/origin";
import { getSessionUser } from "@/lib/auth/guards";
import { sessionCookieOptions } from "@/lib/auth/session";
import { env } from "@/lib/env";
import { db } from "@/lib/db";
import { writeAudit } from "@/lib/audit";

export const POST = withApi(
  { rateLimit: { max: 60, windowMs: 60000, key: "auth-logout" } },
  async ({ req }) => {
    const sessionUser = await getSessionUser();
    let revoked = false;
    if (sessionUser) {
      // One conditional increment — the new cookie signing happens on the
      // next login with the FRESH version (login reads it in the same row).
      await db.user.update({
        where: { id: sessionUser.id },
        data: { sessionVersion: { increment: 1 } },
      });
      revoked = true;
    }
    await writeAudit({
      userId: sessionUser?.id ?? null,
      action: "auth.logout",
      entity: "User",
      entityId: sessionUser?.id,
      ip: clientIp(req),
      // Honest per-run detail: did this logout actually revoke sessions?
      meta: { revoked },
    });
    const res = jsonOk({ loggedOut: true, revoked });
    res.cookies.set(env.focus.cookieName, "", { ...sessionCookieOptions(), maxAge: 0 });
    return res;
  }
);
