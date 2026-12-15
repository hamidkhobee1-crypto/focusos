/**
 * Central environment access. Secrets never live in code — they are provided
 * via environment variables (locally via .env, on Cloudflare via `wrangler secret put`).
 */

function bool(name: string, fallback = false): boolean {
  const v = process.env[name];
  if (v === undefined) return fallback;
  return v === "1" || v.toLowerCase() === "true";
}

export const env = {
  isProd: process.env.NODE_ENV === "production",
  appUrl: process.env.APP_URL ?? "http://localhost:3000",
  authSecret: process.env.AUTH_SECRET ?? "",
  aiProvider: process.env.AI_PROVIDER ?? "",
  aiApiKey: process.env.AI_API_KEY ?? "",
  searchApiBase: process.env.SEARCH_API_BASE ?? "",
  searchApiKey: process.env.SEARCH_API_KEY ?? "",
  // Wave #74 — real phone delivery (Web Push). VAPID key pair (base64url:
  // publicKey = the 65-byte uncompressed P-256 point, privateKey = the 32-byte
  // scalar d) and the RFC 8292 subject (mailto:…). Generated once via
  // scripts/generate-vapid-keys.ts and stored with `wrangler secret put` —
  // never committed. Absent keys mean push is honestly OFF, never faked.
  vapidPublicKey: process.env.VAPID_PUBLIC_KEY ?? "",
  vapidPrivateKey: process.env.VAPID_PRIVATE_KEY ?? "",
  vapidSubject: process.env.VAPID_SUBJECT ?? "mailto:focusos@example.com",
  focus: {
    sessionMaxAgeSeconds: 60 * 60 * 24 * 7, // 7 days
    cookieName: "fos_session",
  },
  dev: {
    seedDemoUser: bool("FOCUSOS_SEED_DEMO", false),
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

/**
 * Wave #74 — Web Push is sendable only when the full VAPID pair exists.
 * Read at CALL time on purpose (the lazyDb Proxy exists for the same reason:
 * on Workers, secrets are only populated inside a request context, so a
 * module-init snapshot would see empty env). The strict base64url/length
 * validation happens in web-push.ts; this drives the honest UI state and the
 * 503 degradation of the push endpoints.
 */
export function pushConfigured(): boolean {
  const publicKey = process.env.VAPID_PUBLIC_KEY ?? "";
  const privateKey = process.env.VAPID_PRIVATE_KEY ?? "";
  return Boolean(publicKey && privateKey);
}
