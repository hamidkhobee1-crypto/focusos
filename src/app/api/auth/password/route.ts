// POST /api/auth/password — change password after verifying the current one.

import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { clientIp } from "@/lib/api/origin";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import { changePasswordSchema } from "@/lib/validation/schemas";
import { writeAudit } from "@/lib/audit";
import { db } from "@/lib/db";

export const POST = withApi(
  { auth: true, rateLimit: { key: "auth:password", max: 5, windowMs: 900000 } },
  async ({ req, user }) => {
    if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
    const body = changePasswordSchema.parse(await req.json());
    const dbUser = await db.user.findUnique({
      where: { id: user.id },
      select: { id: true, passwordHash: true },
    });
    if (!dbUser || !(await verifyPassword(body.currentPassword, dbUser.passwordHash))) {
      throw new ApiError(400, "WRONG_PASSWORD", "گذرواژه فعلی نادرست است.");
    }
    await db.user.update({
      where: { id: user.id },
      data: { passwordHash: await hashPassword(body.newPassword) },
    });
    await writeAudit({
      userId: user.id,
      action: "auth.password_changed",
      entity: "User",
      entityId: user.id,
      ip: clientIp(req),
    });
    return jsonOk({ changed: true });
  }
);
