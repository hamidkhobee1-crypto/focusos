// POST /api/backups/restore — import an exported FocusOS backup (additive, ownership-checked).

import { z } from "zod";
import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { clientIp } from "@/lib/api/origin";
import { restoreBackup } from "@/modules/backups/service";

const bodySchema = z.object({ data: z.unknown() });

export const POST = withApi(
  { auth: true, rateLimit: { max: 3, windowMs: 300_000, key: "backups-restore", user: { max: 3, windowMs: 300_000 } } },
  async ({ req, user }) => {
  if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
  const body = bodySchema.parse(await req.json());
  const result = await restoreBackup(user.id, body.data, clientIp(req));
  return jsonOk({ restored: result.restored });
});
