/**
 * AI provider adapter — the second leg of the model strategy.
 *
 * Primary provider: the Cloudflare Workers AI binding (`env.AI`) — no key
 * management at all. Optional secondary provider: any OpenAI-compatible
 * /chat/completions endpoint, configured ONLY through environment secrets:
 *   AI_API_BASE  — https base URL (e.g. https://api.openai.com/v1)
 *   AI_API_KEY   — the secret key (wrangler secret put AI_API_KEY)
 *   AI_API_MODEL — the model id to call
 * All three must be present, otherwise the provider is inactive and the
 * system honestly reports the primary situation instead. Keys NEVER live in
 * the database, in client payloads, or in logs/errors.
 */

export interface HttpProviderConfig {
  base: string;
  apiKey: string;
  model: string;
}

export interface HttpProviderFailure {
  kind: "unconfigured" | "http" | "bad_output";
  /** Non-sensitive detail (status code / shape) — never the key. */
  detail?: string;
}

export type HttpProviderResult =
  | {
      text: string;
      model: string;
      /** Token usage when the provider reports it (audit §4) — never required. */
      usage?: { prompt_tokens?: number; completion_tokens?: number };
    }
  | { failure: HttpProviderFailure };

export function resolveHttpProvider(env: Record<string, string | undefined> | null | undefined): HttpProviderConfig | null {
  if (!env) return null;
  const base = (env.AI_API_BASE ?? "").trim();
  const apiKey = (env.AI_API_KEY ?? "").trim();
  const model = (env.AI_API_MODEL ?? "").trim();
  if (!base || !apiKey || !model) return null;
  if (!isAllowedProviderBase(base)) return null;
  return { base: base.replace(/\/+$/, ""), apiKey, model };
}

/** Redact any accidental key occurrence before a string reaches logs/errors. */
export function redactSecret(input: string, config: HttpProviderConfig | null): string {
  if (!config?.apiKey) return input;
  return input.split(config.apiKey).join("***");
}

/**
 * TLS rule for provider bases: keys only ever travel over TLS. The single
 * exception is loopback http (localhost / 127.0.0.1 / [::1]) — that traffic
 * never leaves the machine, and the exception exists so local dev and smoke
 * scripts can point the secret-driven adapters at a local provider. Any
 * other http base is rejected exactly as before.
 */
const LOOPBACK_HTTP_RE = /^http:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?(\/|$)/i;

export function isAllowedProviderBase(base: string): boolean {
  if (/^https:\/\//i.test(base)) return true;
  return LOOPBACK_HTTP_RE.test(base);
}

export interface ProviderMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

interface ChatCompletionResponse {
  choices?: Array<{ message?: { content?: unknown } }>;
  usage?: { prompt_tokens?: unknown; completion_tokens?: unknown };
}

/**
 * One chat turn against the OpenAI-compatible provider. Returns a failure
 * object (never throws) so callers degrade honestly; detail strings are
 * redacted and carry no request payload.
 */
export async function httpProviderChat(
  config: HttpProviderConfig,
  messages: ProviderMessage[],
  opts: { maxTokens: number; temperature: number },
  fetchImpl: typeof fetch = fetch
): Promise<HttpProviderResult> {
  try {
    const res = await fetchImpl(`${config.base}/chat/completions`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${config.apiKey}`,
      },
      body: JSON.stringify({
        model: config.model,
        messages,
        max_tokens: opts.maxTokens,
        temperature: opts.temperature,
      }),
      signal: AbortSignal.timeout(30_000),
    });
    if (!res.ok) {
      return { failure: { kind: "http", detail: `status:${res.status}` } };
    }
    const data = (await res.json().catch(() => null)) as ChatCompletionResponse | null;
    const content = data?.choices?.[0]?.message?.content;
    if (typeof content === "string" && content.trim()) {
      const usage =
        data?.usage &&
        typeof data.usage.prompt_tokens === "number" &&
        typeof data.usage.completion_tokens === "number"
          ? { prompt_tokens: data.usage.prompt_tokens, completion_tokens: data.usage.completion_tokens }
          : undefined;
      return { text: content, model: config.model, ...(usage ? { usage } : {}) };
    }
    return { failure: { kind: "bad_output", detail: "empty-content" } };
  } catch (error) {
    const raw = error instanceof Error ? error.message : String(error);
    return { failure: { kind: "http", detail: redactSecret(raw.slice(0, 120), config) } };
  }
}
