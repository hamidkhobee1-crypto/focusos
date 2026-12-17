// POST /api/attempts/[id]/close — close an attempt with its REAL measured
// result (wave #82). SUCCEEDED requires real evidence (success without
// evidence is refused); FAILED requires the eleven-category cause + evidence
// + the analysis' own confidence (a guess is never presented as certainty);
// PARTIAL/UNRESOLVED require an honest result note. Recording reality is
// never blocked by budgets — budgets stop NEW attempts, not honest records.
// Double-close answers 409 (no duplicate result, no inconsistent state).

import { z } from "zod";
import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { clientIp } from "@/lib/api/origin";
import { closeAttempt } from "@/modules/execution/attempts";

const closeSchema = z.object({
  outcome: z.enum(["SUCCEEDED", "PARTIAL", "UNRESOLVED", "FAILED"]),
  minutesSpent: z.number().int().min(0).max(100_000),
  costSpent: z.number().int().min(0).max(1_000_000_000_000).optional(),
  failureCategory: z.string().max(40).optional(),
  failureReason: z.string().max(2000).optional(),
  failureEvidence: z.string().max(2000).optional(),
  failureConfidence: z.string().max(10).optional(),
  failureTemporality: z.string().max(20).optional(),
  successEvidence: z.string().max(2000).optional(),
  resultNote: z.string().max(2000).optional(),
  corrections: z.string().max(2000).optional(),
});

export const POST = withApi<{ id: string }>(
  { auth: true, rateLimit: { max: 30, windowMs: 60_000, key: "adaptive" } },
  async ({ req, params, user }) => {
    if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
    const body = closeSchema.parse(await req.json());
    const result = await closeAttempt(user.id, params.id, body, clientIp(req));
    return jsonOk(result);
  }
);
