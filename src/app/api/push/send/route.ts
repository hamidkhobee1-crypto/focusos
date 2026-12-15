// POST /api/push/send — a REAL test delivery to every registered device (wave #74).
//
// This endpoint runs the full honest pipeline: RFC 8292 VAPID signing, RFC
// 8291 encryption, RFC 8030 POST — and reports the REAL per-device outcome.
// An unreachable endpoint is reported as failed (and stays registered with a
// recorded lastError) — the summary never masks a failure as delivered. This
// is exactly what makes the live smoke possible: a probe subscription to an
// unreachable endpoint must answer { sent: 0, failed: 1 } — the sender ran.

import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { resolveVapidKeys } from "@/lib/push-vapid";
import { fanOutPush, pushTestPayload } from "@/lib/push-fanout";

export const POST = withApi(
  { auth: true, rateLimit: { max: 6, windowMs: 60_000, key: "push:test" } },
  async ({ user }) => {
    if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
    const keys = await resolveVapidKeys();
    if (!keys) {
      throw new ApiError(
        503,
        "PUSH_NOT_CONFIGURED",
        "اعلان پوش روی سرور تنظیم نشده است؛ ارسال آزمایشی صادقانه غیرفعال می‌ماند.",
      );
    }
    const summary = await fanOutPush(user.id, pushTestPayload());
    if (summary === null) {
      throw new ApiError(503, "PUSH_FANOUT_FAILED", "ارسال اعلان به سرویس پوش ناموفق بود؛ هیچ ارسال موفقی جعل نمی‌شود.");
    }
    return jsonOk({
      total: summary.total,
      sent: summary.sent,
      failed: summary.failed,
      pruned: summary.pruned,
      honestNote:
        summary.total === 0
          ? "هیچ دستگاهی ثبت نشده است؛ ابتدا اعلان را روی گوشی فعال کنید."
          : summary.failed > 0
            ? "برخی دستگاه‌ها ارسال را نپذیرفتند؛ وضعیت واقعی هر دستگاه در فهرست پایین ثبت شده است."
            : null,
    });
  },
);
