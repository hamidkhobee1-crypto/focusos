/**
 * Wave 0.28.0 — password recovery primitives (reset tokens + recovery codes).
 *
 * Threat model and honest guarantees:
 *
 *  RESET TOKENS
 *  ------------
 *  The raw token is 256 bits of CSPRNG (32 bytes, base64url). It exists in
 *  exactly two places: the caller's hands (email link / in-app code path
 *  response) and NOWHERE on disk — this module hashes it to SHA-256 hex and
 *  only that hash is persisted (PasswordResetToken.tokenHash). A full
 *  database leak therefore contains nothing that can be redeemed: 256 bits
 *  cannot be guessed, and the hash cannot be inverted into a usable token.
 *  Tokens are single-use (atomic consume in the route), 30-minute TTL.
 *
 *  RECOVERY CODES
 *  --------------
 *  Each code is 8 characters drawn from a 31-character alphabet without the
 *  visually ambiguous pairs (I/L/O/0/1 are absent). Sampling uses REJECTION
 *  SAMPLING (never `random % len`) so every character is exactly equally
 *  likely — a modulo bias here would systematically shrink the keyspace of
 *  the one credential that protects a locked-out account. Codes are stored
 *  ONLY as PBKDF2-SHA256 hashes in the same self-describing format as the
 *  login password (User.passwordHash) — same helper, same 100k iterations —
 *  so a leaked database costs an attacker the same offline work per code as
 *  per password.
 *
 *  TIMING EQUALIZATION
 *  -------------------
 *  Checking a code walks the user's unused codes (≤ 8) and verifies each
 *  against the presented value with real PBKDF2. A wrong code that misses
 *  after fewer attempts would otherwise answer measurably faster than one
 *  that misses after all 8 — an oracle that leaks how many valid codes the
 *  account holds. computeEqualizingBurns() closes it: after a failed walk
 *  the route burns dummy PBKDF2 derivations until the attempt has cost
 *  EXACTLY the full-set cost (8 derivations), whatever the real set size.
 *  The pure function is unit-pinned; burnVerificationCost() performs the
 *  burns against the same fixed decoy hash the login route uses.
 */

import { DUMMY_VERIFY_HASH, hashPassword, verifyPassword } from "@/lib/auth/password";

/** Reset-token lifetime: 30 minutes (the email copy states it in Persian). */
export const RESET_TOKEN_TTL_MS = 30 * 60_000;
export const RESET_TOKEN_TTL_SECONDS = 30 * 60;
export const RESET_TOKEN_TTL_MINUTES = 30;

/** Recovery codes per generated set. The timing budget below assumes it. */
export const RECOVERY_CODES_PER_SET = 8;

/** 8 characters per code → 31^8 ≈ 8.5e11 keyspace, no ambiguous glyphs. */
export const RECOVERY_CODE_LENGTH = 8;
export const RECOVERY_CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

/** Display grouping: the generated code is shown as XXXX-XXXX. */
const GROUP_HALF = RECOVERY_CODE_LENGTH / 2;

const tokenEncoder = new TextEncoder();

function base64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/**
 * 256-bit CSPRNG token, base64url — URL-safe without escaping, safe to
 * embed in an email link query parameter as-is.
 */
export function generateResetToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return base64Url(bytes);
}

/** SHA-256 hex of the raw token — the ONLY form ever persisted. */
export async function hashResetToken(rawToken: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", tokenEncoder.encode(rawToken));
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

const PERSIAN_DIGITS = "۰۱۲۳۴۵۶۷۸۹";
const ARABIC_DIGITS = "٠١٢٣٤٥٦٧٨٩";

/**
 * Fold Persian (۰-۹) and Arabic (٠-٩) digits to ASCII, strip the display
 * grouping (dash/space), trim and uppercase — so a code typed exactly as
 * shown, or in a Persian keyboard layout, normalizes to the canonical form.
 * This is the input boundary; everything downstream sees canonical codes.
 */
export function normalizeRecoveryCode(input: string): string {
  let out = "";
  for (const ch of input) {
    const fa = PERSIAN_DIGITS.indexOf(ch);
    const ar = ARABIC_DIGITS.indexOf(ch);
    if (fa >= 0) out += String(fa);
    else if (ar >= 0) out += String(ar);
    else out += ch;
  }
  return out.replace(/[-\s]/g, "").toUpperCase();
}

/**
 * One unbiased character. Rejection sampling: bytes ≥ 248 (the largest
 * multiple of the 31-char alphabet below 256) are DISCARDED, not wrapped —
 * `random % 31` on the full byte range would make 7 characters of the
 * alphabet slightly likelier than the rest (a real, measured bias class).
 */
function randomAlphabetChar(): string {
  const limit = 256 - (256 % RECOVERY_CODE_ALPHABET.length);
  const buf = new Uint8Array(1);
  for (;;) {
    crypto.getRandomValues(buf);
    const byte = buf[0]!;
    if (byte < limit) return RECOVERY_CODE_ALPHABET[byte % RECOVERY_CODE_ALPHABET.length]!;
  }
}

/** Canonical (ungrouped) 8-character code. */
export function generateCanonicalRecoveryCode(): string {
  let code = "";
  for (let i = 0; i < RECOVERY_CODE_LENGTH; i++) code += randomAlphabetChar();
  return code;
}

/** Display form: XXXX-XXXX (the dash is decorative; normalize accepts both). */
export function formatRecoveryCode(canonical: string): string {
  return `${canonical.slice(0, GROUP_HALF)}-${canonical.slice(GROUP_HALF)}`;
}

/** A fresh set of display-formatted codes. Plaintext exists ONLY here — the
 * caller returns it once to the user and stores hashes exclusively. */
export function generateRecoveryCodes(count: number = RECOVERY_CODES_PER_SET): string[] {
  const codes = new Set<string>();
  while (codes.size < count) codes.add(generateCanonicalRecoveryCode());
  return [...codes].map(formatRecoveryCode);
}

/** Same hashing contract as the login password (PBKDF2-SHA256, 100k). */
export async function recoveryCodeHash(displayCode: string): Promise<string> {
  return hashPassword(normalizeRecoveryCode(displayCode));
}

/** Same verification contract as the login password. */
export async function verifyRecoveryCode(displayCode: string, storedHash: string): Promise<boolean> {
  return verifyPassword(normalizeRecoveryCode(displayCode), storedHash);
}

/**
 * Pure timing-equalization arithmetic: after a failed code walk that
 * attempted `realAttempts` verifications, burn this many dummy derivations
 * so the FAILED attempt costs exactly what a full-set miss costs (8).
 * Never negative; the success path never burns.
 */
export function computeEqualizingBurns(realAttempts: number): number {
  return Math.max(0, RECOVERY_CODES_PER_SET - Math.max(0, realAttempts));
}

/**
 * Burn N real PBKDF2 derivations against the fixed decoy hash — the same
 * constant the login route verifies unknown-email attempts against, so the
 * CPU signature of every failure path matches the full-set miss exactly.
 */
export async function burnVerificationCost(burns: number): Promise<void> {
  for (let i = 0; i < burns; i++) {
    await verifyPassword(`burn-${i}`, DUMMY_VERIFY_HASH);
  }
}
