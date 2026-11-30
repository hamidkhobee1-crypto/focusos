// Shared mapping from a structured-AI failure to an honest Persian 503.
// The error CODE carries the evidence (binding / bad_json / schema …) for
// debugging; the MESSAGE stays a clean, professional sentence for users.

import { ApiError } from "@/lib/api/response";
import type { JsonRunFailure } from "@/lib/ai/run";

export function aiUnavailableError(failure: JsonRunFailure): ApiError {
  // TEMPORARY: trace appended to every branch while root-causing in production.
  const dbg = ` [debug ${failure.trace ?? `${failure.kind} ${failure.model} ${failure.detail ?? ""}`}]`;
  switch (failure.kind) {
    case "no_binding":
      return new ApiError(
        503,
        "AI_UNAVAILABLE",
        "مدل هوش مصنوعی در این محیط در دسترس نیست؛ چند لحظه بعد دوباره امتحان کنید یا فیلدها را دستی پر کنید."
      );
    case "binding":
      console.error(`[ai] binding failure on ${failure.model}: ${failure.detail ?? ""}`);
      return new ApiError(
        503,
        "AI_UNAVAILABLE",
        `مدل هوش مصنوعی موقتاً در دسترس نیست؛ چند لحظه بعد دوباره امتحان کنید.${dbg}`
      );
    case "not_json":
    case "bad_json":
      console.error(`[ai] unparseable output on ${failure.model}: ${failure.detail ?? ""}`);
      return new ApiError(
        502,
        "AI_BAD_OUTPUT",
        `پاسخ مدل قابل استفاده نبود؛ یک بار دیگر تلاش کنید — اگر تکرار شد، فیلدها را دستی پر کنید.${dbg}`
      );
    case "schema":
      console.error(`[ai] schema rejected on ${failure.model}: ${failure.detail ?? ""}`);
      return new ApiError(
        502,
        "AI_BAD_OUTPUT",
        `ساختار پاسخ مدل درست نبود؛ یک بار دیگر تلاش کنید — اگر تکرار شد، فیلدها را دستی پر کنید.${dbg}`
      );
  }
}
