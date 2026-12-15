// POST /api/agent/sweep — the scheduled agent heartbeat (wave #71).
//
// The cron scheduled handler in the worker entry calls this route
// IN-PROCESS with the AGENT_SWEEP_SECRET header. The route is intentionally
// NOT session-authenticated (a cron has no user session) — the secret IS the
// gate, generated once on the Worker by the deploy pipeline and never
// committed. Honest degradation at every wrong turn:
//   - secret unset/weak on the Worker  → 503 SWEEP_NOT_CONFIGURED (a config
//     error must never pretend the sweep ran);
//   - wrong/missing presented secret   → 401 SWEEP_UNAUTHORIZED;
//   - success                          → the real bounded summary, audited.

import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import {
  runAgentSweep,
  sweepSecretConfigured,
  sweepSecretMatches,
  SWEEP_SECRET_HEADER,
} from "@/modules/agent/sweep";

export const POST = withApi(
  { auth: false, rateLimit: { max: 10, windowMs: 3_600_000, key: "agent:sweep" } },
  async ({ req }) => {
    const configured = process.env.AGENT_SWEEP_SECRET;
    if (!sweepSecretConfigured(configured)) {
      throw new ApiError(
        503,
        "SWEEP_NOT_CONFIGURED",
        "ضربان زمان‌بندی‌شدهٔ ایجنت پیکربندی نشده است؛ راز پایش روی Worker تنظیم نشده و پایش صادقانه غیرفعال می‌ماند."
      );
    }
    if (!sweepSecretMatches(configured, req.headers.get(SWEEP_SECRET_HEADER))) {
      throw new ApiError(
        401,
        "SWEEP_UNAUTHORIZED",
        "دسترسی به ضربان زمان‌بندی‌شدهٔ ایجنت مجاز نیست؛ راز ارائه‌شده معتبر نیست."
      );
    }
    const summary = await runAgentSweep();
    return jsonOk({ summary });
  }
);
