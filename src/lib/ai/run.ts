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
import { classifyAiStatus, recordAiOutcome, type AiCallContext } from "@/lib/ai/health";
import { getUserQuotaState, recordAiUsage } from "@/lib/ai/quota";
import {
  httpProviderChat,
  resolveHttpProvider,
  type HttpProviderConfig,
  type ProviderMessage,
} from "@/lib/ai/provider";

/** Minimal shape of the Workers AI binding we rely on. */
interface AiBinding {
  run(model: string, input: unknown): Promise<unknown>;
}

interface AiChatOutput {
  response?: unknown;
  /** Workers AI reports token usage when it can — recorded when present. */
  usage?: { prompt_tokens?: unknown; completion_tokens?: unknown };
}

function numToken(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) && value >= 0
    ? Math.round(value)
    : null;
}

/** Recording is fire-and-honest at the end of every chain (audit §4). */
async function record(meta: AiCallContext | undefined, outcome: Parameters<typeof recordAiOutcome>[1]): Promise<void> {
  if (!meta) return;
  await recordAiOutcome(meta, outcome);
  // Wave 0.27.0-C — the monthly cost ledger finally has its writer: EVERY
  // recorded outcome (success or failure — failed attempts consume provider
  // quota too) counts as one request for the user's monthly cap.
  if (meta.userId) {
    await recordAiUsage(meta.userId, outcome.tokensIn ?? null, outcome.tokensOut ?? null);
  }
}

/* ------------------------- call time bounds (0.27.0-C) ------------------------- */

/** Per-call wall-clock bound for the Workers AI binding (provider leg already
 * carries its own 30s AbortSignal timeout). Env-overridable. */
export const AI_CALL_TIMEOUT_MS = readPositiveInt("AI_CALL_TIMEOUT_MS", 30_000);
/** Total chain deadline: no retry ladder may exceed this wall clock, ever. */
export const AI_CHAIN_DEADLINE_MS = readPositiveInt("AI_CHAIN_DEADLINE_MS", 60_000);

function readPositiveInt(name: string, fallback: number): number {
  const n = Number(process.env[name]);
  return Number.isFinite(n) && n >= 1 ? Math.floor(n) : fallback;
}

/**
 * The binding `ai.run()` historically had NO timeout — a stalled model call
 * hung until the Workers runtime cancelled it. The race bounds the wall
 * clock honestly: the failure message carries "timed out" so the health
 * classifier records it as TIMEOUT, and the chain deadline below stops the
 * retry ladder from stacking five unbounded calls.
 */
export function withCallTimeout<T>(promise: Promise<T>, timeoutMs = AI_CALL_TIMEOUT_MS): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`ai binding call timed out after ${timeoutMs}ms`)), timeoutMs);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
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

/**
 * Worker env for the optional OpenAI-compatible provider (secrets only).
 * On Workers the binding env is authoritative. Outside Workers (next dev /
 * vitest, where getCloudflareContext throws or hands back a wrangler-only
 * dev env) the same secrets may live in the regular Next env (.env.local) —
 * the same source src/lib/env.ts (searchConfigured) already uses, so every
 * AI feature stays locally testable. Production behavior is unchanged:
 * there ctx.env carries the real secrets and the process.env lookup either
 * finds the same values (node-compat copy) or nothing.
 */
function getEnv(): Record<string, string | undefined> | null {
  try {
    const ctx = getCloudflareContext();
    return (ctx.env as unknown as Record<string, string | undefined>) ?? null;
  } catch {
    // Not running on Workers — resolve from the Next env instead.
    return null;
  }
}

/**
 * Optional second leg: the secret-configured OpenAI-compatible provider.
 * Returns null when not configured — the caller then reports the primary
 * situation honestly instead of pretending a provider exists.
 */
async function secondaryProvider(): Promise<HttpProviderConfig | null> {
  return (
    resolveHttpProvider(getEnv()) ??
    resolveHttpProvider(process.env as Record<string, string | undefined>)
  );
}

/** Read-only availability probe for /api/ai/status (no model call is made). */
export async function workersAiAvailable(): Promise<boolean> {
  return (await getAi()) !== null;
}

function toProviderMessages(messages: LlmMessage[]): ProviderMessage[] {
  return messages.map((m) => ({ role: m.role, content: m.content }));
}

export async function runModelText(
  history: AssistantChatMessage[],
  meta?: AiCallContext
): Promise<{ reply: string; model: string } | null> {
  // Wave 0.27.0-C — the monthly cap gate runs BEFORE any model call: a
  // capped-out user spends zero tokens. The caller's existing null contract
  // (assistant falls back to the honest offline reply) degrades gracefully.
  if (meta?.userId) {
    const quota = await getUserQuotaState(meta.userId);
    if (!quota.allowed) {
      console.error(`[ai] user quota exceeded: ${quota.used}/${quota.cap} in ${quota.period} (${meta.endpoint})`);
      return null;
    }
  }
  const startedAt = Date.now();
  const ai = await getAi();
  const input = {
    messages: buildLlmMessages(history),
    max_tokens: 600,
    temperature: 0.4,
  };
  let lastErrorText: string | null = null;
  let lastTriedModel: string | null = null;
  if (ai) {
    for (const model of ASSISTANT_MODELS) {
      if (Date.now() - startedAt > AI_CHAIN_DEADLINE_MS) {
        lastErrorText = `ai chain deadline (${AI_CHAIN_DEADLINE_MS}ms) reached before ${model}`;
        break;
      }
      lastTriedModel = model;
      try {
        const out = (await withCallTimeout(ai.run(model, input))) as AiChatOutput;
        const reply = typeof out.response === "string" ? sanitizeReply(out.response) : "";
        if (reply) {
          await record(meta, {
            status: "OK",
            model,
            latencyMs: Date.now() - startedAt,
            tokensIn: numToken(out.usage?.prompt_tokens),
            tokensOut: numToken(out.usage?.completion_tokens),
          });
          return { reply, model };
        }
        lastErrorText = "empty-response";
      } catch (error) {
        lastErrorText = error instanceof Error ? error.message : String(error);
      }
    }
  }
  // Second leg: secret-configured OpenAI-compatible provider (if any).
  const provider = await secondaryProvider();
  if (provider) {
    const result = await httpProviderChat(provider, input.messages, {
      maxTokens: input.max_tokens,
      temperature: input.temperature,
    });
    if ("text" in result) {
      const reply = sanitizeReply(result.text);
      if (reply) {
        await record(meta, {
          status: "OK",
          model: result.model,
          latencyMs: Date.now() - startedAt,
          tokensIn: numToken(result.usage?.prompt_tokens),
          tokensOut: numToken(result.usage?.completion_tokens),
        });
        return { reply, model: result.model };
      }
      lastErrorText = "empty-response";
    } else {
      lastErrorText = result.failure.detail ?? result.failure.kind;
    }
  }
  await record(meta, {
    status: classifyAiStatus(lastErrorText),
    model: lastTriedModel ?? provider?.model ?? "-",
    latencyMs: Date.now() - startedAt,
    error: `assistant:${lastErrorText ?? "no-reply"}`,
  });
  return null;
}

/**
 * Assistant-turn prefill for the corrective retry: the model CONTINUES from
 * "{" instead of writing prose first — the classic guard against burning the
 * token budget on explanations and cutting the JSON mid-structure.
 */
const JSON_PREFILL = "{";

/**
 * The provider's own daily-free-allocation wording (wave #78 — the honest
 * "why"). The production ledger recorded it verbatim on 2026-12-14:
 *   "4006: you have used up your daily free allocation of 10,000 neurons,
 *    please upgrade to Cloudflare's Workers Paid plan …"
 * Classification matches ONLY the provider's wording — never a bare number,
 * so an ordinary failure can never wear the quota explanation.
 */
export function isProviderQuotaError(detail: string): boolean {
  return /daily free allocation|neurons/i.test(detail);
}

/** Why a structured generation failed — kept small and safe to surface. */
export type JsonRunFailureKind =
  | "no_binding"
  | "binding"
  | "quota"
  | "user_quota"
  | "not_json"
  | "bad_json"
  | "schema";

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
  schema: ZodType<T>,
  meta?: AiCallContext
): Promise<JsonRunResult<T>> {
  // Wave 0.27.0-C — the monthly cap gate runs FIRST: zero tokens spent, an
  // honest user_quota failure, no model attempted (and therefore nothing
  // recorded in the ledger — no provider was reached).
  if (meta?.userId) {
    const quota = await getUserQuotaState(meta.userId);
    if (!quota.allowed) {
      return {
        failure: {
          kind: "user_quota",
          model: "-",
          detail: `monthly cap ${quota.cap} reached (${quota.used} requests in ${quota.period})`,
        },
      };
    }
  }
  const startedAt = Date.now();
  const ai = await getAi();
  const provider = await secondaryProvider();
  // Nothing configured at all → honest "no_binding" (same contract as before
  // the provider adapter existed). Callers answer 503 with a clear message.
  // NOT recorded: no provider was attempted — the absence is surfaced by the
  // providers.* flags in /api/ai/status instead of polluting the error ledger.
  if (!ai && !provider) return { failure: { kind: "no_binding", model: "-" } };

  let last: JsonRunFailure = { kind: "binding", model: "-" };
  let usageIn: number | null = null;
  let usageOut: number | null = null;
  const trace: string[] = [];
  if (ai) {
    for (const model of ASSISTANT_MODELS) {
    const short = model.replace("@cf/meta/", "");
    // Two attempts per model. max_tokens climbs on the retry: Persian prose
    // tokenizes heavily and a mid-JSON cut is the most common silent failure.
    // Since decision #24 the score suggestion also drafts 8 review fields,
    // so the first budget must carry the full profile (~1.3k tokens).
    const budgets = [1500, 2600];
    for (let attempt = 0; attempt < budgets.length; attempt++) {
      if (Date.now() - startedAt > AI_CHAIN_DEADLINE_MS) {
        last = { kind: "binding", model, detail: `ai chain deadline (${AI_CHAIN_DEADLINE_MS}ms) reached` };
        trace.push(`${short}#${attempt + 1}:chain_deadline`);
        console.error(`[ai] ${model}: chain deadline reached — remaining attempts skipped honestly`);
        break;
      }
      const chain =
        attempt === 0
          ? messages
          : [...messages, { role: "assistant" as const, content: JSON_PREFILL }];
      try {
        const out = (await withCallTimeout(ai.run(model, {
          messages: chain,
          max_tokens: budgets[attempt],
          temperature: 0.3,
        }))) as AiChatOutput;
        usageIn = numToken(out.usage?.prompt_tokens) ?? usageIn;
        usageOut = numToken(out.usage?.completion_tokens) ?? usageOut;
        const resp: unknown = out.response;
        let candidate: unknown = null;
        let evidence = "";
        if (typeof resp === "string" && resp.trim()) {
          // Workers AI returns the raw text; with the "{" prefill the
          // continuation omits the opening brace — rebuild it.
          const raw = resp.trimStart().startsWith("{") ? resp : JSON_PREFILL + resp;
          candidate = extractModelJson(raw);
          evidence = snippet(raw).slice(0, 110);
        } else if (resp && typeof resp === "object") {
          // When the model emits pure JSON, Workers AI hands back the
          // already-parsed object — validate it directly.
          candidate = resp;
          evidence = "obj:" + JSON.stringify(resp).slice(0, 110);
        }
        if (candidate === null) {
          last = { kind: resp === undefined ? "not_json" : "bad_json", model, detail: evidence };
          trace.push(`${short}#${attempt + 1}:${resp === undefined ? "undefined" : "unparseable"}:${evidence}`);
          console.error(`[ai] ${model} attempt${attempt + 1}: no usable JSON`, evidence || JSON.stringify(out)?.slice(0, 240));
          continue;
        }
        const checked = schema.safeParse(candidate);
        if (checked.success) {
          await record(meta, {
            status: "OK",
            model,
            latencyMs: Date.now() - startedAt,
            tokensIn: usageIn,
            tokensOut: usageOut,
          });
          return { data: checked.data, model };
        }
        const issue = checked.error.issues[0];
        const where = issue?.path?.length ? issue.path.join(".") : "(root)";
        last = { kind: "schema", model, detail: `${where}: ${issue?.message ?? "invalid"}` };
        trace.push(`${short}#${attempt + 1}:schema:${where}`);
        console.error(`[ai] ${model} attempt${attempt + 1}: schema rejected at ${where}`);
      } catch (error) {
        const detail = error instanceof Error ? error.message.slice(0, 200) : String(error).slice(0, 200);
        // Wave #78 — the provider's daily free allocation is a KNOWN, honest
        // failure mode: it gets its own kind so the user's 503 says WHY
        // (quota exhausted, nothing wrong with their data) instead of a
        // generic "model unavailable".
        last = isProviderQuotaError(detail)
          ? { kind: "quota", model, detail }
          : { kind: "binding", model, detail };
        trace.push(`${short}#${attempt + 1}:throw:${detail.slice(0, 80)}`);
        console.error(`[ai] ${model} attempt${attempt + 1}: run threw`, detail);
        // Do NOT skip the higher-budget retry: transient 429/5xx and
        // budget-dependent failures recover on the next attempt.
        continue;
      }
    }
    }
  }
  // Second leg: the secret-configured OpenAI-compatible provider (if any).
  // The raw reply goes through the same defensive JSON reader + Zod gate —
  // provider brand changes nothing about validation honesty.
  if (provider) {
    trace.push(`${provider.model}:provider:attempt`);
    const result = await httpProviderChat(provider, toProviderMessages(messages), {
      maxTokens: 2200,
      temperature: 0.3,
    });
    if ("text" in result) {
      const raw = result.text.trimStart().startsWith("{") ? result.text : JSON_PREFILL + result.text;
      const candidate = extractModelJson(raw);
      if (candidate !== null) {
        const checked = schema.safeParse(candidate);
        if (checked.success) {
          await record(meta, {
            status: "OK",
            model: result.model,
            latencyMs: Date.now() - startedAt,
            tokensIn: numToken(result.usage?.prompt_tokens),
            tokensOut: numToken(result.usage?.completion_tokens),
          });
          return { data: checked.data, model: result.model };
        }
        const issue = checked.error.issues[0];
        const where = issue?.path?.length ? issue.path.join(".") : "(root)";
        last = { kind: "schema", model: result.model, detail: `${where}: ${issue?.message ?? "invalid"}` };
        trace.push(`${provider.model}:schema:${where}`);
      } else {
        last = { kind: "bad_json", model: result.model, detail: snippet(result.text).slice(0, 110) };
        trace.push(`${provider.model}:unparseable`);
      }
    } else {
      const providerDetail = result.failure.detail ?? "";
      last = isProviderQuotaError(providerDetail)
        ? { kind: "quota", model: provider.model, detail: providerDetail }
        : { kind: "binding", model: provider.model, detail: providerDetail };
      trace.push(`${provider.model}:${result.failure.kind}:${providerDetail}`);
    }
  }
  const failure = { ...last, trace: trace.join(" | ") };
  await record(meta, {
    status: classifyAiStatus(`${failure.kind} ${failure.detail ?? ""}`),
    model: failure.model,
    latencyMs: Date.now() - startedAt,
    tokensIn: usageIn,
    tokensOut: usageOut,
    error: `json:${failure.kind}:${failure.model}:${failure.detail ?? ""}`,
  });
  return { failure };
}
