/**
 * The ONE safe resolver for the `?next=` login-flow parameter (reconciliation
 * wave 0.27.1-E, closing the audit residual carried by the parallel hardening
 * line). The bug this closes: a raw `next.startsWith("/")` check accepted
 * protocol-relative ("//evil.com") and backslash ("/\evil.com") forms, which
 * browsers resolve as CROSS-ORIGIN navigations — an open redirect reachable
 * through a crafted login link (`/login?next=//evil.com`).
 *
 * Contract: a value is a genuine internal redirect only when it is a
 * root-relative single-`/` path (optionally with query/hash). Everything
 * else — absolute URLs, `javascript:`, protocol-relative, backslash forms,
 * control-character smuggling, whitespace padding, absurd lengths, null —
 * gets the honest fallback. Never throws, never guesses.
 */

const DEFAULT_FALLBACK = "/dashboard";
/** Beyond this length a "path" is not navigation, it is a payload. */
const MAX_LENGTH = 2048;

export function safeInternalNext(next: unknown, fallback: string = DEFAULT_FALLBACK): string {
  if (typeof next !== "string") return fallback;
  // Control characters can smuggle separators past naive checks (CRLF
  // header-splitting in older stacks, NUL truncation): reject wholesale.
  if (/[\u0000-\u001f\u007f]/.test(next)) return fallback;
  if (next.length === 0 || next.length > MAX_LENGTH) return fallback;
  const trimmed = next.trim();
  if (trimmed !== next) return fallback;
  // MUST start with exactly one "/" and that "/" must NOT be followed by
  // another "/" (protocol-relative) or "\" (Windows-style, browser-normalized
  // to a scheme-relative form). `///evil.com` and `/\\evil.com` die here.
  if (!next.startsWith("/")) return fallback;
  if (next[1] === "/" || next[1] === "\\") return fallback;
  // Reject anything that looks like a scheme or an authority anywhere it
  // could hide ("://" after the first segment, e.g. "/redirect?url=https://").
  // The query of an internal page may legitimately contain "://", but the
  // honest trade-off (documented in the test) is: a login redirect never
  // needs to carry one — fall back rather than parse URLs by hand.
  if (next.includes("://")) return fallback;
  if (next.includes("\\")) return fallback;
  return next;
}
