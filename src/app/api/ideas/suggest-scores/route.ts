// POST /api/ideas/suggest-scores — AI drafts the FULL scoring profile (decision
// #24): the 8 weighted criteria scores (multiples of 5, matching the slider
// grid) with a short Persian reason per criterion, an overall rationale AND
// the 8 analytical review fields (strengths / weaknesses / cost / time /
// assumptions / missing info / risks / next action). Suggestions only: the
// user edits and saves with the normal flow.

import { z } from "zod";
import {
  buildScoreSuggestionMessages,
  normalizeScoreSuggestion,
  renderDeepProfileText,
  scoreSuggestionSchema,
} from "@/lib/ai/helpers";
import { runModelJson } from "@/lib/ai/run";
import { aiUnavailableError } from "@/lib/ai/errors";
import { idString } from "@/lib/validation/schemas";
import { db } from "@/lib/db";
import { ApiError, jsonOk, withApi } from "@/lib/api/response";

const bodySchema = z.object({ ideaId: idString });

export const POST = withApi(
  { auth: true, rateLimit: { key: "score-suggest", max: 15, windowMs: 5 * 60_000 } },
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
        capitalNotes: true,
        difficultyNotes: true,
        riskNotes: true,
        // Wave 57 — the deep profile feeds competitiveEdge/revenue scoring.
        // Wave 67 — the five comprehensive families feed it too.
        features: true,
        competitors: true,
        revenuePaths: true,
        strengths: true,
        weaknesses: true,
        productionSteps: true,
        advertisingChannels: true,
        acquisitionChannels: true,
        category: true,
      },
    });
    if (!idea) throw new ApiError(404, "IDEA_NOT_FOUND", "ایده یافت نشد.");

    const result = await runModelJson(
      buildScoreSuggestionMessages({
        title: idea.title,
        description: idea.description,
        problem: idea.problem,
        targetCustomer: idea.targetCustomer,
        revenueModel: idea.revenueModel,
        capitalNotes: idea.capitalNotes,
        difficultyNotes: idea.difficultyNotes,
        riskNotes: idea.riskNotes,
        ...renderDeepProfileText({
          features: idea.features,
          competitors: idea.competitors,
          revenuePaths: idea.revenuePaths,
          strengths: idea.strengths,
          weaknesses: idea.weaknesses,
          productionSteps: idea.productionSteps,
          advertisingChannels: idea.advertisingChannels,
          acquisitionChannels: idea.acquisitionChannels,
        }),
        category: idea.category,
      }),
      scoreSuggestionSchema,
      { endpoint: "ideas/suggest-scores", userId: user.id, role: "ANALYST" }
    );
    if ("failure" in result) throw aiUnavailableError(result.failure);

    return jsonOk({
      suggestion: normalizeScoreSuggestion(result.data),
      source: result.model,
    });
  }
);
