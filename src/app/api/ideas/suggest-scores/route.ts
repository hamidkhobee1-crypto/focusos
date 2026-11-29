// POST /api/ideas/suggest-scores — AI suggests the 6 weighted criteria scores
// (multiples of 5, matching the slider grid) with a short Persian reason per
// criterion and an overall rationale. Suggestions only: the user edits and
// saves with the normal flow.

import { z } from "zod";
import {
  buildScoreSuggestionMessages,
  normalizeScoreSuggestion,
  scoreSuggestionSchema,
} from "@/lib/ai/helpers";
import { runModelJson } from "@/lib/ai/run";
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
        category: idea.category,
      }),
      scoreSuggestionSchema
    );
    if (!result) {
      throw new ApiError(
        503,
        "AI_UNAVAILABLE",
        "مدل هوش مصنوعی موقتاً در دسترس نیست؛ چند لحظه بعد دوباره امتحان کنید."
      );
    }

    return jsonOk({
      suggestion: normalizeScoreSuggestion(result.data),
      source: result.model,
    });
  }
);
