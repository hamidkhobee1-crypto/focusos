// POST /api/retention/sweep — the scheduled data-retention sweep (hardening wave).
//
// Same gate discipline as the agent/reminder sweeps: the cron scheduled
// handler calls this route IN-PROCESS with the shared AGENT_SWEEP_SECRET
// header (one secret, one gate, three phases). Honest degradation at every
// wrong turn:
//   - secret unset/weak on the Worker  → 503 RETENTION_NOT_CONFIGURED;
//   - wrong/missing presented secret   → 401 RETENTION_UNAUTHORIZED;
//   - success                          → the real deleted counts, audited.

import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import {
  runRetentionSweep,
  retentionSecretConfigured,
  retentionSecretMatches,
  RETENTION_SECRET_HEADER,
} from "@/modules/retention/sweep";

export const POST = withApi(
  { auth: false, rateLimit: { max: 10, windowMs: 3_600_000, key: "retention:sweep" } },
  async ({ req }) => {
    const configured = process.env.AGENT_SWEEP_SECRET;
    if (!retentionSecretConfigured(configured)) {
      throw new ApiError(
        503,
        "RETENTION_NOT_CONFIGURED",
        "پالایش نگهداشت داده‌ها پیکربندی نشده است؛ راز پایش روی Worker تنظیم نشده و پالایش صادقانه غیرفعال می‌ماند."
      );
    }
    if (!retentionSecretMatches(configured, req.headers.get(RETENTION_SECRET_HEADER))) {
      throw new ApiError(
        401,
        "RETENTION_UNAUTHORIZED",
        "دسترسی به پالایش نگهداشت داده‌ها مجاز نیست؛ راز ارائه‌شده معتبر نیست."
      );
    }
    const summary = await runRetentionSweep();
    return jsonOk({ summary });
  }
);
