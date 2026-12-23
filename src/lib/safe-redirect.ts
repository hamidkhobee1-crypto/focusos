/**
 * Safe internal-redirect resolution for the `?next=` login-flow parameter.
 *
 * The bug this closes (hardening wave): the client accepted any value that
 * `startsWith("/")` as an internal path — but BOTH `//evil.com` and
 * `/\evil.com` satisfy that predicate, and the browser resolves each as a
 * CROSS-ORIGIN navigation (protocol-relative // and the `\` path quirk),
 * turning a crafted login link into an open redirect. Middleware only ever
 * WRITES plain pathnames, but the URL parameter itself is attacker-constructible.
 *
 * The rule is intentionally strict and client-safe (no server imports):
 *   - must start with exactly one "/";
 *   - must NOT start with "//" (protocol-relative) or "/\" (backslash quirk);
 *   - control characters are rejected outright.
 * Anything else falls back to the dashboard — never an error, never a guess.
 */
const FALLBACK = "/dashboard";

export function safeInternalNext(raw: string | null | undefined, fallback: string = FALLBACK): string {
  if (typeof raw !== "string") return fallback;
  if (raw.length === 0 || raw.length > 2048) return fallback;
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f]/.test(raw)) return fallback;
  if (!raw.startsWith("/")) return fallback;
  if (raw.startsWith("//") || raw.startsWith("/\\")) return fallback;
  return raw;
}
