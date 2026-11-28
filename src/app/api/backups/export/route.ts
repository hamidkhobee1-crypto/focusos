// GET /api/backups/export — download the full JSON backup (with checksum header) or a per-entity CSV.

import { NextResponse } from "next/server";
import { z } from "zod";
import { ApiError, withApi } from "@/lib/api/response";
import { exportBackup, exportCsv } from "@/modules/backups/service";

const querySchema = z.object({
  format: z.enum(["json", "csv"]).default("json"),
  entity: z.enum(["tasks", "time-entries", "ideas"]).optional(),
});

export const GET = withApi({ auth: true }, async ({ req, user }) => {
  if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
  const query = querySchema.parse(Object.fromEntries(req.nextUrl.searchParams));
  if (query.format === "csv") {
    if (!query.entity) {
      throw new ApiError(400, "ENTITY_REQUIRED", "برای خروجی CSV انتخاب موجودیت الزامی است.");
    }
    const csv = await exportCsv(user.id, query.entity);
    return new NextResponse(csv, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="focusos-${query.entity}.csv"`,
      },
    });
  }
  const { json, checksum } = await exportBackup(user.id);
  return new NextResponse(json, {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="focusos-backup-${Date.now()}.json"`,
      "X-Backup-Checksum": checksum,
    },
  });
});
