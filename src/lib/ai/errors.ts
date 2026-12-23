// Shared mapping from a structured-AI failure to an honest Persian 503.
// The error CODE carries the evidence (binding / bad_json / schema …) for
// debugging; the MESSAGE stays a clean, professional sentence for users.
// Per-attempt evidence goes to console (wrangler tail) via runModelJson.

import { ApiError } from "@/lib/api/response";
import type { JsonRunFailure } from "@/lib/ai/run";

export function aiUnavailableError(failure: JsonRunFailure): ApiError {
  switch (failure.kind) {
    case "no_binding":
      return new ApiError(
        503,
        "AI_UNAVAILABLE",
        "مدل هوش مصنوعی در این محیط در دسترس نیست؛ چند لحظه بعد دوباره امتحان کنید یا فیلدها را دستی پر کنید."
      );
    case "binding":
      return new ApiError(
        503,
        "AI_UNAVAILABLE",
        "مدل هوش مصنوعی موقتاً در دسترس نیست؛ چند لحظه بعد دوباره امتحان کنید یا فیلدها را دستی پر کنید."
      );
    case "quota":
      // Wave #78 — the provider's OWN honest failure mode (2026-12-14 ledger:
      // Workers AI free plan daily allocation). The message answers the
      // owner's «چرا» directly: the quota ran out, the user's data is fine.
      return new ApiError(
        503,
        "AI_QUOTA_EXHAUSTED",
        "سهمیهٔ روزانهٔ ارائه‌دهندهٔ مدل در پلن رایگان تمام شده است — این خطا ربطی به داده‌های شما ندارد. سهمیه هر روز بازنشانی می‌شود؛ کمی بعد یا فردا دوباره تلاش کنید، یا فیلدها را دستی پر کنید. برای رفع این محدودیت، ارائه‌دهندهٔ دوم در پیکربندی سیستم قابل فعال‌شدن است."
      );
    case "user_quota":
      // Wave 0.27.0-C — the USER's own monthly ceiling (aiMonthlyRequestCap)
      // refused the call BEFORE any model invocation: zero tokens spent. The
      // honest why travels in the failure detail; the manual alternative
      // stays available in every AI surface.
      return new ApiError(
        429,
        "AI_MONTHLY_QUOTA_EXCEEDED",
        "سقف ماهانهٔ درخواست‌های هوش مصنوعی این حساب تکمیل شده است — با آغاز ماه بعد دوباره باز می‌شود؛ تا آن‌هنگام می‌توانید فرم‌ها و تحلیل‌ها را دستی انجام دهید."
      );
    case "not_json":
    case "bad_json":
      return new ApiError(
        502,
        "AI_BAD_OUTPUT",
        "پاسخ مدل قابل استفاده نبود؛ یک بار دیگر تلاش کنید — اگر تکرار شد، فیلدها را دستی پر کنید."
      );
    case "schema":
      return new ApiError(
        502,
        "AI_BAD_OUTPUT",
        "ساختار پاسخ مدل درست نبود؛ یک بار دیگر تلاش کنید — اگر تکرار شد، فیلدها را دستی پر کنید."
      );
  }
}
