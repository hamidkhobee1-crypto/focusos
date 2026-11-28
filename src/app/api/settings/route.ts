// GET/PATCH /api/settings — read or update the user profile and preferences.

import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { clientIp } from "@/lib/api/origin";
import { settingsUpdateSchema } from "@/lib/validation/schemas";
import { writeAudit } from "@/lib/audit";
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

export const PATCH = withApi({ auth: true }, async ({ req, user }) => {
  if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
  const body = settingsUpdateSchema.parse(await req.json());
  if (body.name) {
    await db.user.update({ where: { id: user.id }, data: { name: body.name } });
  }
  const settingsData = {
    ...(body.theme !== undefined ? { theme: body.theme } : {}),
    ...(body.timezone !== undefined ? { timezone: body.timezone } : {}),
    ...(body.dailyCapacityMinutes !== undefined ? { dailyCapacityMinutes: body.dailyCapacityMinutes } : {}),
    ...(body.currency !== undefined ? { currency: body.currency } : {}),
  };
  const settings = await db.userSettings.upsert({
    where: { userId: user.id },
    create: { userId: user.id, ...settingsData },
    update: settingsData,
  });
  await writeAudit({
    userId: user.id,
    action: "settings.updated",
    entity: "UserSettings",
    entityId: settings.id,
    ip: clientIp(req),
  });
  const updatedUser = await db.user.findUniqueOrThrow({
    where: { id: user.id },
    select: { id: true, email: true, name: true },
  });
  return jsonOk({ user: updatedUser, settings });
});
