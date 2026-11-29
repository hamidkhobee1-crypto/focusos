// POST /api/assistant — Persian in-app guide backed by Cloudflare Workers AI.
// Model chain first (ASSISTANT_MODELS), local Persian knowledge base as the
// always-available fallback. The reply source is returned honestly so the UI
// can label who answered.

import { getCloudflareContext } from "@opennextjs/cloudflare";
import {
  ASSISTANT_MODELS,
  ASSISTANT_OFFLINE_REPLY,
  assistantRequestSchema,
  buildLlmMessages,
  fallbackAnswer,
  sanitizeReply,
  type AssistantChatMessage,
} from "@/lib/assistant";
import { ApiError, jsonOk, withApi } from "@/lib/api/response";

/** Minimal shape of the Workers AI binding we rely on. */
interface AiBinding {
  run(model: string, input: unknown): Promise<unknown>;
}

interface AiChatOutput {
  response?: unknown;
}

async function runModelChain(
  history: AssistantChatMessage[]
): Promise<{ reply: string; model: string } | null> {
  let ai: AiBinding | undefined;
  try {
    const ctx = getCloudflareContext();
    ai = (ctx.env as unknown as { AI?: AiBinding }).AI;
  } catch {
    // Not running on Workers (local dev / tests) — fall through to KB.
    return null;
  }
  if (!ai) return null;

  const input = {
    messages: buildLlmMessages(history),
    max_tokens: 600,
    temperature: 0.4,
  };

  for (const model of ASSISTANT_MODELS) {
    try {
      const out = (await ai.run(model, input)) as AiChatOutput;
      const reply = typeof out.response === "string" ? sanitizeReply(out.response) : "";
      if (reply) return { reply, model };
    } catch {
      // Try the next model in the chain before giving up.
      continue;
    }
  }
  return null;
}

export const POST = withApi(
  { auth: true, rateLimit: { key: "assistant", max: 12, windowMs: 5 * 60_000 } },
  async ({ req, user }) => {
    if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
    const body = assistantRequestSchema.parse(await req.json());

    const aiResult = await runModelChain(body.messages);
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
