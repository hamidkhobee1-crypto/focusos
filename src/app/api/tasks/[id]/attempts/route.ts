// GET/POST /api/tasks/[id]/attempts — the strategy-attempt ledger of a task
// (wave #82, «Adaptive Persistence & Strategy Memory»). GET lists the task's
// attempts with its derived guard (caps, escalation, budgets — all real
// numbers). POST starts a new attempt: the backend enforcement point for the
// caps (per-strategy cap via fingerprint similarity, distinct-strategy
// escalation, total-attempts cap, time/cost budgets, one open attempt per
// task, reuse justification) and the memory retrieval the choice is grounded
// in. The response carries the fresh guard + the advisory memory report.

import { z } from "zod";
import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { clientIp } from "@/lib/api/origin";
import { listAttempts, startAttempt } from "@/modules/execution/attempts";

const startSchema = z.object({
  strategyTitle: z.string().trim().min(3).max(200),
  hypothesis: z.string().max(2000).default(""),
  approach: z.string().max(2000).default(""),
  toolsUsed: z.string().max(500).default(""),
  replacesAttemptId: z.string().min(1).optional().nullable(),
  reuseJustification: z.string().max(2000).optional().nullable(),
});

export const GET = withApi<{ id: string }>({ auth: true }, async ({ params, user }) => {
  if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
  const ledger = await listAttempts(user.id, { taskId: params.id });
  return jsonOk(ledger);
});

export const POST = withApi<{ id: string }>(
  { auth: true, rateLimit: { max: 30, windowMs: 60_000, key: "adaptive" } },
  async ({ req, params, user }) => {
    if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
    const body = startSchema.parse(await req.json());
    const result = await startAttempt(user.id, params.id, body, clientIp(req));
    return jsonOk(result);
  }
);
