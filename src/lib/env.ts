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
