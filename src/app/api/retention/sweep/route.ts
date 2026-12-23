// POST /api/retention/sweep — the scheduled retention sweep (security-audit
// fix). Bounded, batched cleanup for the three unbounded-growth tables
// (RateLimitWindow / AIRequest / read Notifications); AuditLog is
// deliberately never touched (no explicit policy = no deletion).
//
// The cron scheduled handler in the worker entry calls this route
// IN-PROCESS with the same AGENT_SWEEP_SECRET header the agent and reminder
// sweeps use (one secret, one gate, three heartbeat phases). The route is
// intentionally NOT session-authenticated (a cron has no user session) —
// the secret IS the gate. Honest degradation at every wrong turn:
//   - secret unset/weak on the Worker  → 503 RETENTION_NOT_CONFIGURED;
//   - wrong/missing presented secret   → 401 RETENTION_UNAUTHORIZED;
//   - success                          → the real per-target summary, audited.

import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { runRetentionSweep } from "@/modules/retention/sweep";
import {
  sweepSecretConfigured,
  sweepSecretMatches,
  SWEEP_SECRET_HEADER,
} from "@/modules/agent/sweep";

export const POST = withApi(
  { auth: false, rateLimit: { max: 10, windowMs: 3_600_000, key: "retention:sweep" } },
  async ({ req }) => {
    const configured = process.env.AGENT_SWEEP_SECRET;
    if (!sweepSecretConfigured(configured)) {
      throw new ApiError(
        503,
        "RETENTION_NOT_CONFIGURED",
        "پاک‌سازی زمان‌بندی‌شده پیکربندی نشده است؛ راز پایش روی Worker تنظیم نشده و پاک‌سازی صادقانه غیرفعال می‌ماند."
      );
    }
    if (!sweepSecretMatches(configured, req.headers.get(SWEEP_SECRET_HEADER))) {
      throw new ApiError(
        401,
        "RETENTION_UNAUTHORIZED",
        "دسترسی به پاک‌سازی زمان‌بندی‌شده مجاز نیست؛ راز ارائه‌شده معتبر نیست."
      );
    }
    const summary = await runRetentionSweep();
    return jsonOk({ summary });
  }
);
