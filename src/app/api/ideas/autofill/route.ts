// POST /api/ideas/autofill — AI-completes the whole idea form from a title
// (and optional short description). Output is always a complete, editable
// suggestion; every field stays user-editable afterwards.

import {
  buildIdeaAutofillMessages,
  ideaAutofillInputSchema,
  ideaAutofillSchema,
  normalizeAutofill,
} from "@/lib/ai/helpers";
import { runModelJson } from "@/lib/ai/run";
import { ApiError, jsonOk, withApi } from "@/lib/api/response";

export const POST = withApi(
  { auth: true, rateLimit: { key: "idea-autofill", max: 15, windowMs: 5 * 60_000 } },
  async ({ req, user }) => {
    if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
    const input = ideaAutofillInputSchema.parse(await req.json());

    const result = await runModelJson(
      buildIdeaAutofillMessages(input.title, input.description ?? ""),
      ideaAutofillSchema
    );
    if (!result) {
      throw new ApiError(
        503,
        "AI_UNAVAILABLE",
        "مدل هوش مصنوعی موقتاً در دسترس نیست؛ چند لحظه بعد دوباره امتحان کنید یا فیلدها را دستی پر کنید."
      );
    }

    return jsonOk({ fields: normalizeAutofill(result.data), source: result.model });
  }
);
