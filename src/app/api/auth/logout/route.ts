// POST /api/auth/logout — clear the session cookie and audit the logout.

import { jsonOk, withApi } from "@/lib/api/response";
import { clientIp } from "@/lib/api/origin";
import { getSessionUser } from "@/lib/auth/guards";
import { sessionCookieOptions } from "@/lib/auth/session";
import { env } from "@/lib/env";
import { writeAudit } from "@/lib/audit";

export const POST = withApi({rateLimit: { max: 60, windowMs: 60000, key: "auth-logout" }, }, async ({ req }) => {
  const sessionUser = await getSessionUser();
  await writeAudit({
    userId: sessionUser?.id ?? null,
    action: "auth.logout",
    entity: "User",
    entityId: sessionUser?.id,
    ip: clientIp(req),
  });
  const res = jsonOk({ loggedOut: true });
  res.cookies.set(env.focus.cookieName, "", { ...sessionCookieOptions(), maxAge: 0 });
  return res;
});
