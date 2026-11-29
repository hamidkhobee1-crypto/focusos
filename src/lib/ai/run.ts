/**
 * Shared Workers AI runner for all AI features.
 * - runModelText: chat-style reply for the floating assistant.
 * - runModelJson: strict-JSON structured replies, validated by Zod, with one
 *   corrective retry per model before moving down the chain.
 * Model chain + honest null on total failure (callers answer with 503).
 */

import { getCloudflareContext } from "@opennextjs/cloudflare";
import type { ZodType } from "zod";
import { ASSISTANT_MODELS, buildLlmMessages, sanitizeReply, type AssistantChatMessage } from "@/lib/assistant";
import { parseModelJson, type LlmMessage } from "@/lib/ai/helpers";

/** Minimal shape of the Workers AI binding we rely on. */
interface AiBinding {
  run(model: string, input: unknown): Promise<unknown>;
}

interface AiChatOutput {
  response?: unknown;
}

async function getAi(): Promise<AiBinding | null> {
  try {
    const ctx = getCloudflareContext();
    return (ctx.env as unknown as { AI?: AiBinding }).AI ?? null;
  } catch {
    // Not running on Workers (local dev / tests).
    return null;
  }
}

export async function runModelText(
  history: AssistantChatMessage[]
): Promise<{ reply: string; model: string } | null> {
  const ai = await getAi();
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
      continue;
    }
  }
  return null;
}

const RETRY_NOTE = "خروجی قبلی JSON معتبر نبود. فقط و فقط یک JSON معتبر مطابق ساختار خواسته‌شده بده.";

export async function runModelJson<T>(
  messages: LlmMessage[],
  schema: ZodType<T>
): Promise<{ data: T; model: string } | null> {
  const ai = await getAi();
  if (!ai) return null;
  for (const model of ASSISTANT_MODELS) {
    // Two attempts per model: the second one feeds back the JSON reminder.
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const chain = attempt === 0 ? messages : [...messages, { role: "assistant" as const, content: "…", }, { role: "user" as const, content: RETRY_NOTE }];
        const out = (await ai.run(model, {
          messages: chain,
          max_tokens: 1200,
          temperature: 0.3,
        })) as AiChatOutput;
        if (typeof out.response === "string") {
          const data = parseModelJson(out.response, schema);
          if (data) return { data, model };
        }
      } catch {
        break; // binding/model-level failure — move to the next model
      }
    }
  }
  return null;
}
