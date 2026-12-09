// PUT/DELETE /api/auth/avatar — profile picture management.
//
// The client downscales to 256×256 JPEG via canvas before upload, but the
// server re-validates everything (validateAvatarDataUrl: mime whitelist,
// base64 shape, decoded size cap, magic-byte sniffing). Storage is a
// data-URL on the User row — honest, atomic, no bucket dependency.
// Both mutations are rate-limited and audit-logged (profile is a security
// visible surface: the avatar shows next to the identity everywhere).

import { z } from "zod";
import { db } from "@/lib/db";
import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { writeAudit } from "@/lib/audit";
import { clientIp } from "@/lib/api/origin";
import { validateAvatarDataUrl } from "@/lib/validation/avatar";

const putSchema = z.object({ dataUrl: z.string() });

const AVATAR_ERROR_COPY: Record<string, { status: number; code: string; message: string }> = {
  AVATAR_FORMAT: {
    status: 400,
    code: "AVATAR_FORMAT",
    message: "عکس باید یک تصویر معتبر PNG، JPEG یا WebP باشد.",
  },
  AVATAR_TOO_LARGE: {
    status: 413,
    code: "AVATAR_TOO_LARGE",
    message: "حجم عکس بیش از حد مجاز است؛ تصویر کوچک‌تری انتخاب کنید.",
  },
  AVATAR_MIME_MISMATCH: {
    status: 400,
    code: "AVATAR_MIME_MISMATCH",
    message: "محتوای فایل با قاعدهٔ اعلام‌شده مطابقت ندارد.",
  },
};

export const PUT = withApi(
  { auth: true, rateLimit: { max: 10, windowMs: 60_000, key: "avatar-put" } },
  async ({ req, user }) => {
    if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
    const body = putSchema.parse(await req.json());
    const validated = validateAvatarDataUrl(body.dataUrl);
    if (!validated.ok) {
      const copy = AVATAR_ERROR_COPY[validated.code] ?? AVATAR_ERROR_COPY.AVATAR_FORMAT;
      throw new ApiError(copy.status, copy.code, copy.message);
    }
    const updated = await db.user.update({
      where: { id: user.id },
      data: { avatar: validated.dataUrl },
      select: { id: true, avatar: true },
    });
    await writeAudit({
      userId: user.id,
      action: "profile.avatar_updated",
      entity: "User",
      entityId: user.id,
      meta: { mime: validated.mime, bytes: validated.decodedBytes },
      ip: clientIp(req),
    });
    return jsonOk({ avatar: updated.avatar });
  }
);

export const DELETE = withApi(
  { auth: true, rateLimit: { max: 10, windowMs: 60_000, key: "avatar-delete" } },
  async ({ user }) => {
    if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
    await db.user.update({
      where: { id: user.id },
      data: { avatar: null },
      select: { id: true },
    });
    await writeAudit({
      userId: user.id,
      action: "profile.avatar_removed",
      entity: "User",
      entityId: user.id,
      ip: undefined,
    });
    return jsonOk({ avatar: null });
  }
);
