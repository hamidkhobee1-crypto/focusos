/**
 * Shared Workers AI runner for all AI features.
 * - runModelText: chat-style reply for the floating assistant.
 * - runModelJson: strict-JSON structured replies, validated by Zod, with one
 *   corrective retry per model before moving down the chain. Every failure
 *   mode is classified (binding/http/bad_json/schema) so the caller can
 *   answer honestly and the deployed worker stays debuggable.
 * Model chain + explicit failure report on total failure (callers answer 503).
 */

import { getCloudflareContext } from "@opennextjs/cloudflare";
import type { ZodType } from "zod";
import { ASSISTANT_MODELS, buildLlmMessages, sanitizeReply, type AssistantChatMessage } from "@/lib/assistant";
import { extractModelJson, type LlmMessage } from "@/lib/ai/helpers";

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

/**
 * Assistant-turn prefill for the corrective retry: the model CONTINUES from
 * "{" instead of writing prose first — the classic guard against burning the
 * token budget on explanations and cutting the JSON mid-structure.
 */
const JSON_PREFILL = "{";

/** Why a structured generation failed — kept small and safe to surface. */
export type JsonRunFailureKind = "no_binding" | "binding" | "not_json" | "bad_json" | "schema";

export interface JsonRunFailure {
  kind: JsonRunFailureKind;
  /** Last model tried, or the failing stage when no model was reached. */
  model: string;
  /** Short, non-sensitive evidence: zod issue or head/tail of the raw reply. */
  detail?: string;
  /** Compact per-attempt evidence for the whole run (model:kind:detail). */
  trace?: string;
}

export type JsonRunResult<T> = { data: T; model: string } | { failure: JsonRunFailure };

function snippet(raw: string): string {
  const flat = raw.replace(/\s+/g, " ").trim();
  if (flat.length <= 140) return flat;
  return `${flat.slice(0, 70)} …[${flat.length} chars]… ${flat.slice(-70)}`;
}

export async function runModelJson<T>(
  messages: LlmMessage[],
  schema: ZodType<T>
): Promise<JsonRunResult<T>> {
  const ai = await getAi();
  if (!ai) return { failure: { kind: "no_binding", model: "-" } };

  let last: JsonRunFailure = { kind: "binding", model: "-" };
  const trace: string[] = [];
  for (const model of ASSISTANT_MODELS) {
    const short = model.replace("@cf/meta/", "");
    // Two attempts per model. max_tokens climbs on the retry: Persian prose
    // tokenizes heavily and a mid-JSON cut is the most common silent failure.
    const budgets = [1200, 2200];
    for (let attempt = 0; attempt < budgets.length; attempt++) {
      const chain =
        attempt === 0
          ? messages
          : [...messages, { role: "assistant" as const, content: JSON_PREFILL }];
      try {
        const out = (await ai.run(model, {
          messages: chain,
          max_tokens: budgets[attempt],
          temperature: 0.3,
        })) as AiChatOutput;
        // Defensive extraction: most chat models return {response: string},
        // but some return an object with a text field — handle both.
        const resp: unknown = out.response;
        const text =
          typeof resp === "string"
            ? resp
            : resp !== null && typeof resp === "object" &&
                typeof (resp as { text?: unknown }).text === "string"
              ? (resp as { text: string }).text
              : null;
        if (text === null) {
          last = { kind: "not_json", model, detail: `response type: ${typeof resp}` };
          trace.push(`${short}#${attempt + 1}:not_json:${typeof resp}`);
          console.error(
            `[ai] ${model} attempt${attempt + 1}: response not a string`,
            JSON.stringify(out)?.slice(0, 240) ?? "(unserializable)"
          );
          continue;
        }
        // With the "{" prefill the continuation omits the opening brace.
        const raw = text.trimStart().startsWith("{") ? text : JSON_PREFILL + text;
        const extracted = extractModelJson(raw);
        if (!extracted) {
          last = { kind: "bad_json", model, detail: snippet(raw) };
          trace.push(`${short}#${attempt + 1}:bad_json:${snippet(raw).slice(0, 60)}`);
          console.error(`[ai] ${model} attempt${attempt + 1}: unparseable reply`, snippet(raw));
          continue;
        }
        const checked = schema.safeParse(extracted);
        if (checked.success) return { data: checked.data, model };
        const issue = checked.error.issues[0];
        const where = issue?.path?.length ? issue.path.join(".") : "(root)";
        last = { kind: "schema", model, detail: `${where}: ${issue?.message ?? "invalid"}` };
        trace.push(`${short}#${attempt + 1}:schema:${where}`);
        console.error(`[ai] ${model} attempt${attempt + 1}: schema rejected at ${where}`);
      } catch (error) {
        const detail = error instanceof Error ? error.message.slice(0, 200) : String(error).slice(0, 200);
        last = { kind: "binding", model, detail };
        trace.push(`${short}#${attempt + 1}:throw:${detail.slice(0, 80)}`);
        console.error(`[ai] ${model} attempt${attempt + 1}: run threw`, detail);
        // Do NOT skip the higher-budget retry: transient 429/5xx and
        // budget-dependent failures recover on the next attempt.
        continue;
      }
    }
  }
  return { failure: { ...last, trace: trace.join(" | ") } };
}
