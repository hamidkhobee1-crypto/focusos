// POST /api/opportunities/radar — AI revenue-opportunity radar (decision #37).
//
// Turns the user's OWN recorded idea into 3–6 advisory revenue hypotheses.
// Honesty contract: proposals are returned to the client ONLY — nothing is
// persisted, no audit row (read-only operation), every saved proposal goes
// through the normal POST /api/opportunities with sourceType AI and
// credibility UNKNOWN after explicit user review. Failures degrade honestly
// through the shared AI chain (503 AI_UNAVAILABLE / 502 AI_BAD_OUTPUT) —
// the route never fabricates proposals, sources, or credibility.

import { z } from "zod";
import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { runModelJson } from "@/lib/ai/run";
import { aiUnavailableError } from "@/lib/ai/errors";
import {
  buildAiRadarMessages,
  normalizeAiRadar,
  sanitizeAiRadarOutput,
  aiRadarSchema,
} from "@/modules/opportunities/ai-radar";
import { db } from "@/lib/db";

const bodySchema = z.object({ ideaId: z.string().min(1) });

export const POST = withApi(
  { auth: true, rateLimit: { key: "opportunities-radar", max: 10, windowMs: 5 * 60_000 } },
  async ({ req, user }) => {
    if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
    const { ideaId } = bodySchema.parse(await req.json());

    const idea = await db.idea.findFirst({
      where: { id: ideaId, userId: user.id },
      select: {
        title: true,
        description: true,
        problem: true,
        targetCustomer: true,
        revenueModel: true,
        category: true,
        tags: true,
      },
    });
    if (!idea) throw new ApiError(404, "IDEA_NOT_FOUND", "ایده یافت نشد.");

    const result = await runModelJson(buildAiRadarMessages(idea), aiRadarSchema);
    if ("failure" in result) throw aiUnavailableError(result.failure);

    const radar = sanitizeAiRadarOutput(normalizeAiRadar(result.data));
    return jsonOk({
      status: "ok" as const,
      ideaId,
      summary: radar.summary,
      proposals: radar.proposals,
      model: result.model,
    });
  }
);
