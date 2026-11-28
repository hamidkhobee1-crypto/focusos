// GET /api/backups — list recent backup records for the user.

import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { listBackups } from "@/modules/backups/service";

export const GET = withApi({ auth: true }, async ({ user }) => {
  if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
  const backups = await listBackups(user.id);
  return jsonOk({ backups });
});
