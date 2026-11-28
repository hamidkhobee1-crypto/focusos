// GET /api/auth/me — current session user together with their settings.

import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { db } from "@/lib/db";

export const GET = withApi({ auth: true }, async ({ user }) => {
  if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
  const settings = await db.userSettings.upsert({
    where: { userId: user.id },
    create: { userId: user.id },
    update: {},
  });
  return jsonOk({ user, settings });
});
