/**
 * Unit — the AI quota gate + call-time bounds (wave 0.27.0-C). Pure pieces:
 * the UTC period key, the cap decision (0 = uncapped — the shipped semantic
 * that supersedes the never-implemented "0 = AI disabled" comment), the
 * binding-call timeout (the failure message must carry "timed out" so the
 * health classifier records TIMEOUT honestly), and the 429 error mapping.
 */
import { describe, expect, it } from "vitest";
import { currentPeriod, quotaDecision } from "@/lib/ai/quota";
import { withCallTimeout, AI_CALL_TIMEOUT_MS, AI_CHAIN_DEADLINE_MS } from "@/lib/ai/run";
import { classifyAiStatus } from "@/lib/ai/health";
import { aiUnavailableError } from "@/lib/ai/errors";

describe("AI usage period + cap decision", () => {
  it("the period key is the UTC month, zero-padded", () => {
    expect(currentPeriod(new Date(2026, 11, 23, 5, 0, 0))).toBe("2026-12"); // local Dec 23 → UTC-dependent
    const utcJan = new Date(Date.UTC(2027, 0, 1, 12, 0, 0));
    expect(currentPeriod(utcJan)).toBe("2027-01");
  });

  it("cap 0 = uncapped; a positive cap is a hard ceiling", () => {
    expect(quotaDecision(0, 0).uncapped).toBe(true);
    expect(quotaDecision(0, 999_999).allowed).toBe(true);
    expect(quotaDecision(100, 99).allowed).toBe(true);
    expect(quotaDecision(100, 100).allowed).toBe(false);
    expect(quotaDecision(100, 500).allowed).toBe(false);
  });
});

describe("binding call timeout + chain deadline", () => {
  it("a fast call resolves untouched", async () => {
    const result = await withCallTimeout(Promise.resolve("fast"), 1_000);
    expect(result).toBe("fast");
  });

  it("a stalled call rejects with the honest 'timed out' message (→ TIMEOUT ledger)", async () => {
    const stalled = new Promise<string>(() => undefined); // never settles
    await expect(withCallTimeout(stalled, 25)).rejects.toThrow(/timed out/);
    expect(classifyAiStatus("ai binding call timed out after 25ms")).toBe("TIMEOUT");
  });

  it("the defaults are real, bounded numbers", () => {
    expect(AI_CALL_TIMEOUT_MS).toBeGreaterThanOrEqual(1_000);
    expect(AI_CHAIN_DEADLINE_MS).toBeGreaterThanOrEqual(AI_CALL_TIMEOUT_MS);
  });
});

describe("the user_quota failure maps to an honest 429", () => {
  it("429 AI_MONTHLY_QUOTA_EXCEEDED with the manual-alternative message", () => {
    const error = aiUnavailableError({ kind: "user_quota", model: "-", detail: "monthly cap 50 reached" });
    expect(error.status).toBe(429);
    expect(error.code).toBe("AI_MONTHLY_QUOTA_EXCEEDED");
    expect(error.message).toContain("سقف ماهانه");
  });
});
