// POST /api/ideas/intake — Smart Idea Intake (AI).
//
// The user writes ONE natural sentence; the model extracts the idea profile.
// NOTHING is saved here: the response is an unconfirmed proposal the UI must
// show for review (edit / confirm / reject fields / mark unknowns) before the
// normal POST /api/ideas saves it with provenance metadata.
//
// Honesty rules: no AI binding → 503 with a clear Persian message; failures are
// classified (never silently swallowed); extraction confidence is advisory and
// shown to the user; AI output is never presented as evidence.

import { z } from "zod";
import {
  buildIdeaIntakeMessages,
  ideaIntakeSchema,
  normalizeIdeaIntake,
} from "@/lib/ai/helpers";
import { runModelJson } from "@/lib/ai/run";
import { aiUnavailableError } from "@/lib/ai/errors";
import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { findSimilarIdeas } from "@/modules/ideas/service";
import { db } from "@/lib/db";

const bodySchema = z.object({
  sentence: z.string().trim().min(10, "جمله را کمی کامل‌تر بنویسید (حداقل ۱۰ نویسه)").max(500),
});

export const POST = withApi(
  { auth: true, rateLimit: { key: "idea-intake", max: 12, windowMs: 5 * 60_000 } },
  async ({ req, user }) => {
    if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد شوید.");
    const { sentence } = bodySchema.parse(await req.json());

    const result = await runModelJson(buildIdeaIntakeMessages(sentence), ideaIntakeSchema, {
      endpoint: "ideas/intake",
      userId: user.id,
      role: "EXECUTOR",
    });
    if ("failure" in result) throw aiUnavailableError(result.failure);

    const proposal = normalizeIdeaIntake(result.data);
    // Duplicate detection runs BEFORE save so the user sees possible merges.
    const similarIdeas = await findSimilarIdeas(user.id, proposal.title);

    return jsonOk({
      proposal,
      similarIdeas,
      // Explicit provenance reminder for the client — every field of this
      // proposal is EXTRACTED until the user confirms/edits it on save.
      provenance: "EXTRACTED",
      model: result.model,
    });
  }
);
