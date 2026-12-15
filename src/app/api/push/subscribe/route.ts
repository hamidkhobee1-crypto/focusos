// POST /api/push/subscribe — register one real device for Web Push (wave #74).
//
// The browser hands out (endpoint, keys) after the user ACCEPTS the
// permission prompt — this endpoint only stores what the push service needs
// to deliver (RFC 8291 client keys). Strict validation keeps garbage out:
//  - endpoint: https URL only (push services are always https)
//  - p256dh: base64url of the 65-byte uncompressed P-256 point
//  - auth: base64url of 16 bytes (the RFC 8291 auth secret)
//  - a user caps at MAX_PUSH_TARGETS devices — the oldest row is refused
//    beyond the cap (bounded fan-out, honest 409)
// Re-subscribing the SAME endpoint overwrites its row (rotation, fresh keys).

import { z } from "zod";
import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { db } from "@/lib/db";
import { resolveVapidKeys } from "@/lib/push-vapid";
import { MAX_PUSH_TARGETS } from "@/lib/push-fanout";

const B64U_RE = /^[A-Za-z0-9\-_]+$/;

export const subscribeSchema = z.object({
  endpoint: z
    .string()
    .trim()
    .min(10)
    .max(2048)
    .refine((v) => v.startsWith("https://"), "اندپوینت اعلان باید https باشد"),
  keys: z.object({
    p256dh: z
      .string()
      .trim()
      .regex(B64U_RE, "کلید p256dh باید base64url باشد")
      .refine((v) => {
        const bytes = Math.floor((v.length * 3) / 4);
        return bytes === 65;
      }, "کلید p256dh باید نقطهٔ ۶۵ بایتی P-256 باشد"),
    auth: z
      .string()
      .trim()
      .regex(B64U_RE, "کلید auth باید base64url باشد")
      .refine((v) => Math.floor((v.length * 3) / 4) >= 16 && Math.floor((v.length * 3) / 4) <= 32, "کلید auth باید ۱۶ تا ۳۲ بایت باشد"),
  }),
  deviceLabel: z.string().trim().max(80).default(""),
  userAgent: z.string().trim().max(200).default(""),
});

export const POST = withApi(
  { auth: true, rateLimit: { max: 20, windowMs: 60_000, key: "push:subscribe" } },
  async ({ req, user }) => {
    if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
    const keys = await resolveVapidKeys();
    if (!keys) {
      throw new ApiError(
        503,
        "PUSH_NOT_CONFIGURED",
        "اعلان پوش روی سرور تنظیم نشده است؛ کلیدهای VAPID روی Worker موجود نیست و فعال‌سازی صادقانه غیرفعال می‌ماند.",
      );
    }
    const body = subscribeSchema.parse(await req.json());

    const existing = await db.pushSubscription.findUnique({ where: { endpoint: body.endpoint } });
    if (existing && existing.userId !== user.id) {
      // The endpoint belongs to another user (e.g. a stale device transferred
      // between accounts) — refuse honestly instead of silently hijacking.
      throw new ApiError(409, "PUSH_ENDPOINT_TAKEN", "این اندپوینت اعلان به حساب دیگری گره خورده است.");
    }

    const count = await db.pushSubscription.count({ where: { userId: user.id } });
    if (!existing && count >= MAX_PUSH_TARGETS) {
      throw new ApiError(409, "PUSH_CAP_REACHED", `سقف ${MAX_PUSH_TARGETS} دستگاه پر است؛ ابتدا یک دستگاه را حذف کنید.`);
    }

    const row = await db.pushSubscription.upsert({
      where: { endpoint: body.endpoint },
      create: {
        userId: user.id,
        endpoint: body.endpoint,
        p256dh: body.keys.p256dh,
        auth: body.keys.auth,
        deviceLabel: body.deviceLabel,
        userAgent: body.userAgent,
      },
      update: {
        userId: user.id,
        p256dh: body.keys.p256dh,
        auth: body.keys.auth,
        deviceLabel: body.deviceLabel,
        userAgent: body.userAgent,
        lastError: null,
      },
    });
    return jsonOk({ id: row.id, deviceLabel: row.deviceLabel });
  },
);
