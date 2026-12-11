/**
 * Web-search provider adapter for the opportunities radar — the same
 * secret-driven strategy as the AI adapter (src/lib/ai/provider.ts).
 *
 * Optional provider: any Brave Search API-compatible endpoint, configured
 * ONLY through environment secrets:
 *   SEARCH_API_BASE   — https base URL (e.g. https://api.search.brave.com/res/v1)
 *   SEARCH_API_KEY    — the secret key (wrangler secret put SEARCH_API_KEY)
 *   SEARCH_API_COUNT  — optional result count, clamped to 1..20 (default 10)
 * Base and key must both be present and the base must be https, otherwise
 * the adapter stays inactive and the system honestly reports the
 * unconfigured situation. Keys NEVER live in the database, in client
 * payloads, or in logs/errors.
 */

import { isAllowedProviderBase } from "@/lib/ai/provider";

export interface SearchProviderConfig {
  base: string;
  apiKey: string;
  count: number;
}

export interface SearchProviderFailure {
  kind: "http" | "bad_output";
  /** Non-sensitive detail (status code / shape) — never the key. */
  detail?: string;
}

export interface WebSearchHit {
  title: string;
  url: string;
  snippet: string;
  /**
   * Wave #52 — optional freshness signal from the provider (Brave-compatible
   * `age`, e.g. an ISO datetime or "3 months ago"). Parsed defensively by
   * the market-research layer; absent on providers that do not send it.
   */
  age?: string;
}

export type SearchProviderResult =
  | { results: WebSearchHit[] }
  | { failure: SearchProviderFailure };

export function resolveSearchProvider(
  env: Record<string, string | undefined> | null | undefined
): SearchProviderConfig | null {
  if (!env) return null;
  const base = (env.SEARCH_API_BASE ?? "").trim();
  const apiKey = (env.SEARCH_API_KEY ?? "").trim();
  if (!base || !apiKey) return null;
  if (!isAllowedProviderBase(base)) return null; // keys only ever travel over TLS (loopback dev exception)
  const parsed = Number.parseInt(env.SEARCH_API_COUNT ?? "", 10);
  const count = Number.isFinite(parsed) ? Math.min(Math.max(parsed, 1), 20) : 10;
  return { base: base.replace(/\/+$/, ""), apiKey, count };
}

/** Redact any accidental key occurrence before a string reaches logs/errors. */
export function redactSearchSecret(input: string, config: SearchProviderConfig | null): string {
  if (!config?.apiKey) return input;
  return input.split(config.apiKey).join("***");
}

interface BraveSearchResponse {
  web?: {
    results?: Array<{ title?: unknown; url?: unknown; description?: unknown; age?: unknown }>;
  };
}

/**
 * One real web search. Returns a failure object (never throws) so callers
 * degrade honestly; detail strings are redacted and carry no payload.
 * Results are raw provider output — the caller must present them as
 * proposals and never persist them without explicit user confirmation.
 */
export async function webSearch(
  config: SearchProviderConfig,
  query: string,
  fetchImpl: typeof fetch = fetch
): Promise<SearchProviderResult> {
  try {
    const res = await fetchImpl(
      `${config.base}/web/search?q=${encodeURIComponent(query)}&count=${config.count}`,
      {
        method: "GET",
        headers: {
          accept: "application/json",
          "x-subscription-token": config.apiKey,
        },
        signal: AbortSignal.timeout(15_000),
      }
    );
    if (!res.ok) {
      return { failure: { kind: "http", detail: `status:${res.status}` } };
    }
    const data = (await res.json().catch(() => null)) as BraveSearchResponse | null;
    const raw = data?.web?.results;
    if (!Array.isArray(raw)) {
      return { failure: { kind: "bad_output", detail: "missing-web-results" } };
    }
    const results = raw
      .filter((r) => typeof r?.title === "string" && typeof r?.url === "string")
      .slice(0, config.count)
      .map((r) => ({
        title: r.title as string,
        url: r.url as string,
        snippet: typeof r.description === "string" ? r.description : "",
        // Wave #52 — carry the provider's real age signal when present so the
        // freshness classifier works on provider data, never a guess.
        ...(typeof r.age === "string" && r.age.trim() ? { age: r.age.slice(0, 40) } : {}),
      }));
    return { results };
  } catch (error) {
    const raw = error instanceof Error ? error.message : String(error);
    return {
      failure: { kind: "http", detail: redactSearchSecret(raw.slice(0, 120), config) },
    };
  }
}
