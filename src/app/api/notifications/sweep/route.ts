// POST /api/notifications/sweep — the scheduled reminder sweep (wave #76).
//
// The cron scheduled handler in the worker entry calls this route
// IN-PROCESS with the same AGENT_SWEEP_SECRET header the agent sweep uses
// (one secret, one gate, two heartbeat phases). The route is intentionally
// NOT session-authenticated (a cron has no user session) — the secret IS
// the gate. Honest degradation at every wrong turn:
//   - secret unset/weak on the Worker  → 503 SWEEP_NOT_CONFIGURED (a config
//     error must never pretend the sweep ran);
//   - wrong/missing presented secret   → 401 SWEEP_UNAUTHORIZED;
//   - success                          → the real bounded summary, audited
//     (`notifications.sweep` audit row, per-user failures included).

import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { runReminderSweep } from "@/modules/notifications/sweep";
import {
  sweepSecretConfigured,
  sweepSecretMatches,
  SWEEP_SECRET_HEADER,
} from "@/modules/agent/sweep";

export const POST = withApi(
  { auth: false, rateLimit: { max: 10, windowMs: 3_600_000, key: "notifications:sweep" } },
  async ({ req }) => {
    const configured = process.env.AGENT_SWEEP_SECRET;
    if (!sweepSecretConfigured(configured)) {
      throw new ApiError(
        503,
        "SWEEP_NOT_CONFIGURED",
        "یادآور زمان‌بندی‌شده پیکربندی نشده است؛ راز پایش روی Worker تنظیم نشده و پایش صادقانه غیرفعال می‌ماند."
      );
    }
    if (!sweepSecretMatches(configured, req.headers.get(SWEEP_SECRET_HEADER))) {
      throw new ApiError(
        401,
        "SWEEP_UNAUTHORIZED",
        "دسترسی به یادآور زمان‌بندی‌شده مجاز نیست؛ راز ارائه‌شده معتبر نیست."
      );
    }
    const summary = await runReminderSweep();
    return jsonOk({ summary });
  }
);
