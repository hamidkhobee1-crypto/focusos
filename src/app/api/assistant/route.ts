// POST /api/assistant — Persian in-app guide backed by Cloudflare Workers AI.
// Model chain first (ASSISTANT_MODELS), local Persian knowledge base as the
// always-available fallback. The reply source is returned honestly so the UI
// can label who answered.

import {
  ASSISTANT_OFFLINE_REPLY,
  assistantRequestSchema,
  fallbackAnswer,
} from "@/lib/assistant";
import { runModelText } from "@/lib/ai/run";
import { ApiError, jsonOk, withApi } from "@/lib/api/response";

export const POST = withApi(
  { auth: true, rateLimit: { key: "assistant", max: 12, windowMs: 5 * 60_000 } },
  async ({ req, user }) => {
    if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
    const body = assistantRequestSchema.parse(await req.json());

    const aiResult = await runModelText(body.messages);
    if (aiResult) {
      return jsonOk({ reply: aiResult.reply, source: aiResult.model });
    }

    // Fallback: local Persian knowledge base (or the honest offline reply).
    const lastUser = [...body.messages].reverse().find((m) => m.role === "user");
    const kbReply = lastUser ? fallbackAnswer(lastUser.content) : null;
    return jsonOk({
      reply: kbReply ?? ASSISTANT_OFFLINE_REPLY,
      source: "fallback",
    });
  }
);
