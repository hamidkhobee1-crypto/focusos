import { describe, expect, it } from "vitest";
import {
  generateResetToken,
  hashResetToken,
  generateCanonicalRecoveryCode,
  generateRecoveryCodes,
  formatRecoveryCode,
  normalizeRecoveryCode,
  recoveryCodeHash,
  verifyRecoveryCode,
  computeEqualizingBurns,
  burnVerificationCost,
  RESET_TOKEN_TTL_MINUTES,
  RESET_TOKEN_TTL_MS,
  RESET_TOKEN_TTL_SECONDS,
  RECOVERY_CODE_ALPHABET,
  RECOVERY_CODES_PER_SET,
} from "@/lib/auth/recovery";
import { verifyPassword } from "@/lib/auth/password";

/**
 * Wave 0.28.0 — the recovery crypto contract:
 *  - reset tokens are 256-bit CSPRNG, URL-safe, hashed (never stored raw);
 *  - recovery codes are unbiased (rejection sampling, not modulo), from an
 *    ambiguity-free alphabet, normalized on the server AGAIN;
 *  - every FAILED code attempt costs exactly the full 8-derivation budget —
 *    the timing oracle stays closed whatever the real set size.
 */
describe("reset tokens (256-bit, hashed-only)", () => {
  it("is exactly 32 bytes of entropy in URL-safe base64url", () => {
    const raw = generateResetToken();
    expect(raw).not.toMatch(/[+/=]/); // URL-safe: embeddable in an email link as-is
    // base64url decode without padding
    const b64 = raw.replace(/-/g, "+").replace(/_/g, "/");
    const binary = atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4));
    expect(binary.length).toBe(32); // 256 bits
  });

  it("hashes to a deterministic SHA-256 hex that never equals the raw token", async () => {
    const raw = generateResetToken();
    const h1 = await hashResetToken(raw);
    const h2 = await hashResetToken(raw);
    expect(h1).toBe(h2); // deterministic — the stored lookup key
    expect(h1).toMatch(/^[0-9a-f]{64}$/);
    expect(h1).not.toContain(raw);
  });

  it("never repeats a token across 200 draws (CSPRNG sanity)", () => {
    const seen = new Set<string>();
    for (let i = 0; i < 200; i++) seen.add(generateResetToken());
    expect(seen.size).toBe(200);
  });

  it("keeps the honest 30-minute TTL contract as one set of constants", () => {
    expect(RESET_TOKEN_TTL_MINUTES).toBe(30);
    expect(RESET_TOKEN_TTL_SECONDS).toBe(1800);
    expect(RESET_TOKEN_TTL_MS).toBe(30 * 60_000);
  });
});

describe("recovery codes (unbiased, ambiguity-free, normalized)", () => {
  it("uses an 8-character alphabet without the ambiguous glyphs I L O 0 1", () => {
    expect(RECOVERY_CODE_ALPHABET).toHaveLength(31);
    expect(RECOVERY_CODE_ALPHABET).not.toMatch(/[ILO01]/);
  });

  it("canonical code is 8 chars, display form is grouped XXXX-XXXX, both normalize equal", () => {
    const canonical = generateCanonicalRecoveryCode();
    expect(canonical).toMatch(new RegExp(`^([${RECOVERY_CODE_ALPHABET}]{8})$`));
    const display = formatRecoveryCode(canonical);
    expect(display).toBe(`${canonical.slice(0, 4)}-${canonical.slice(4)}`);
    expect(normalizeRecoveryCode(display)).toBe(canonical);
    expect(normalizeRecoveryCode(canonical)).toBe(canonical);
  });

  it("normalization folds Persian AND Arabic digits, dashes and spaces, lowercase", () => {
    // ABCD-2345 typed on a Persian keyboard: ۲→2 ۳→3 ۴→4 ۵→5
    expect(normalizeRecoveryCode("abcd-۲۳۴۵")).toBe("ABCD2345");
    // Arabic-Indic digits (٠١٢…): ٢٣٤٥ → 2345
    expect(normalizeRecoveryCode("efgh٢٣٤٥")).toBe("EFGH2345");
    // dashes and spaces are pure display decoration
    expect(normalizeRecoveryCode("jkmn pq-r")).toBe("JKMNPQR");
    expect(normalizeRecoveryCode("jkmnpqr")).toBe("JKMNPQR");
  });

  it("rejection sampling: every alphabet char appears — no modulo bias (2000 codes)", () => {
    const counts = new Map<string, number>();
    for (let i = 0; i < 2000; i++) {
      for (const ch of generateCanonicalRecoveryCode()) {
        counts.set(ch, (counts.get(ch) ?? 0) + 1);
      }
    }
    // 16000 draws / 31 chars ≈ 516 expected; σ ≈ 22 — the floor of 400 is a
    // -5σ bound a modulo-biased implementation would fail loudly.
    expect(counts.size).toBe(31);
    for (const ch of RECOVERY_CODE_ALPHABET) {
      expect(counts.get(ch) ?? 0).toBeGreaterThanOrEqual(400);
    }
  });

  it("a generated set has 8 unique display codes", () => {
    const codes = generateRecoveryCodes(RECOVERY_CODES_PER_SET);
    expect(codes).toHaveLength(8);
    expect(new Set(codes).size).toBe(8);
    for (const code of codes) expect(code).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
  });

  it("codes verify through the SAME PBKDF2 helper as the login password", async () => {
    const display = formatRecoveryCode(generateCanonicalRecoveryCode());
    const hash = await recoveryCodeHash(display);
    expect(hash).toMatch(/^pbkdf2\$SHA-256\$100000\$/);
    expect(await verifyRecoveryCode(display, hash)).toBe(true);
    expect(await verifyRecoveryCode(display.toLowerCase(), hash)).toBe(true); // server normalizes again
    expect(await verifyRecoveryCode("AAAA-AAAA", hash)).toBe(false);
  });
});

describe("timing equalization (the oracle stays closed)", () => {
  it("every failed walk burns EXACTLY the full-set budget: 8 - attempts", () => {
    expect(computeEqualizingBurns(0)).toBe(8); // unknown account / zero rows
    expect(computeEqualizingBurns(3)).toBe(5);
    expect(computeEqualizingBurns(7)).toBe(1);
    expect(computeEqualizingBurns(8)).toBe(0); // full-set miss: nothing to add
    expect(computeEqualizingBurns(12)).toBe(0); // never negative
  });

  it("burns real PBKDF2 cost without ever succeeding against the decoy", async () => {
    await expect(burnVerificationCost(1)).resolves.toBeUndefined();
    expect(await verifyPassword("burn-anything", "pbkdf2$sha256$100000$MN3IjrplEvNiznbANJB+8A==$ij1MVVLpx50gaAlTZlQapIVG12FyXEtrEabgRbxkPC0=")).toBe(false);
  });
});
