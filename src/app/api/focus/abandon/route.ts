// POST /api/focus/abandon — abandon the ACTIVE focus session WITHOUT
// recording time (the honest money rule is untouched) — wave #80: the
// abandonment now lands in the pause ledger with a MANDATORY structured
// reason (category + reason + next action). The review's phase-1 core:
// «توقف اجباری همراه با دلیل» — enforced here in the backend, not by
// hiding buttons in the UI.

import { z } from "zod";
import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { clientIp } from "@/lib/api/origin";
import { interruptFocus } from "@/modules/execution/pauses";

const abandonSchema = z.object({
  category: z.enum(["PERSONAL", "TECHNICAL", "RESOURCE_MISSING", "NEW_PRIORITY", "ENERGY", "OTHER"]),
  reason: z.string().trim().min(1).max(2000),
  nextAction: z.string().trim().min(1).max(2000),
});

export const POST = withApi(
  { auth: true, rateLimit: { max: 60, windowMs: 60_000, key: "focus-abandon" } },
  async ({ req, user }) => {
    if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
    const body = abandonSchema.safeParse(await req.json().catch(() => null));
    if (!body.success) {
      throw new ApiError(
        400,
        "PAUSE_FIELDS_REQUIRED",
        "توقف جلسه بدون ثبت دلیل، دسته‌بندی و اقدام بعدی انجام نمی‌شود."
      );
    }
    const record = await interruptFocus(user.id, body.data, clientIp(req));
    return jsonOk({ abandoned: true, pauseRecordId: record.id });
  }
);
