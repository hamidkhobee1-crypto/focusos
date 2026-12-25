/**
 * Central environment access. Secrets never live in code — they are provided
 * via environment variables (locally via .env, on Cloudflare via `wrangler secret put`).
 */

export const env = {
  isProd: process.env.NODE_ENV === "production",
  appUrl: process.env.APP_URL ?? "http://localhost:3000",
  authSecret: process.env.AUTH_SECRET ?? "",
  aiProvider: process.env.AI_PROVIDER ?? "",
  aiApiKey: process.env.AI_API_KEY ?? "",
  searchApiBase: process.env.SEARCH_API_BASE ?? "",
  searchApiKey: process.env.SEARCH_API_KEY ?? "",
  focus: {
    sessionMaxAgeSeconds: 60 * 60 * 24 * 7, // 7 days
    cookieName: "fos_session",
  },
} as const;

/**
 * AUTH_SECRET is required in production; local dev falls back to a fixed
 * development-only secret so the app runs out of the box with a warning.
 */
export function authSecret(): string {
  if (env.authSecret) return env.authSecret;
  if (env.isProd) {
    throw new Error(
      "AUTH_SECRET is required in production. Set it with `wrangler secret put AUTH_SECRET`."
    );
  }
  return "focusos-dev-only-secret-do-not-use-in-production";
}

export function aiConfigured(): boolean {
  return Boolean(env.aiProvider && env.aiApiKey);
}

/**
 * Quick hint whether a web-search secret pair exists. The strict https/
 * validation happens in resolveSearchProvider — this only drives the honest
 * UI state (search card vs. explicit disabled message).
 */
export function searchConfigured(): boolean {
  return Boolean(env.searchApiBase && env.searchApiKey);
}

// ── Wave 0.28.0 — password recovery (optional email channel) ──
// The Resend credentials are read at CALL time, never snapshotted at module
// load: tests flip them per case, and a `wrangler secret put` rotation is
// picked up by running isolates without a redeploy. An empty key means the
// email channel is honestly OFF — the forgot route answers 503
// EMAIL_NOT_CONFIGURED and guides the user to the in-app recovery codes.

export function resendApiKey(): string {
  return (process.env.RESEND_API_KEY ?? "").trim();
}

export function resendFrom(): string {
  return (process.env.RESEND_FROM ?? "").trim() || "FocusOS <onboarding@resend.dev>";
}

export function emailConfigured(): boolean {
  return resendApiKey().length > 0;
}
