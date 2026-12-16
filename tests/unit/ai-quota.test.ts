/**
 * Unit — wave #78: the provider's daily-free-allocation failure gets its
 * own honest classification. The production AIRequest ledger recorded the
 * exact wording on 2026-12-14 («4006: you have used up your daily free
 * allocation of 10,000 neurons …») — before this wave every AI surface
 * answered with the generic «مدل موقتاً در دسترس نیست», leaving the owner
 * asking «چرا؟». Now the 503 says WHY: the quota ran out, the user's data
 * is fine. Classification matches ONLY the provider's wording — never a
 * bare number — so an ordinary failure can never wear the quota message.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { ApiError } from "@/lib/api/response";
import { aiUnavailableError } from "@/lib/ai/errors";
import { isProviderQuotaError } from "@/lib/ai/run";

const ROOT = resolve(__dirname, "../..");

/** Verbatim from the production ledger (2026-12-14, ideas/intake). */
const REAL_LEDGER_DETAIL =
  "4006: you have used up your daily free allocation of 10,000 neurons, please upgrade to Cloudflare's Workers Paid plan if you would like to continue usage.";

describe("provider daily-quota classification (wave #78 — the honest «چرا»)", () => {
  it("recognizes the exact wording recorded in the production ledger", () => {
    expect(isProviderQuotaError(REAL_LEDGER_DETAIL)).toBe(true);
    expect(isProviderQuotaError("You have used up your daily free allocation of neurons.")).toBe(true);
    expect(isProviderQuotaError("model ran out of neurons")).toBe(true);
  });

  it("never misclassifies ordinary failures (bare numbers, timeouts, 5xx)", () => {
    expect(isProviderQuotaError("4006")).toBe(false);
    expect(isProviderQuotaError("request took 4006 ms")).toBe(false);
    expect(isProviderQuotaError("Internal server error (500)")).toBe(false);
    expect(isProviderQuotaError("The operation was aborted due to timeout")).toBe(false);
    expect(isProviderQuotaError("")).toBe(false);
  });

  it("maps kind=quota to an honest 503 that answers «چرا» and clears the data", () => {
    const error = aiUnavailableError({ kind: "quota", model: "@cf/meta/llama-3.1-8b-instruct-fast" });
    expect(error).toBeInstanceOf(ApiError);
    const apiError = error as ApiError;
    expect(apiError.status).toBe(503);
    expect(apiError.code).toBe("AI_QUOTA_EXHAUSTED");
    expect(apiError.message).toContain("سهمیهٔ روزانهٔ ارائه‌دهندهٔ مدل");
    // The owner's actual question — the message must explicitly clear the data.
    expect(apiError.message).toContain("ربطی به داده‌های شما ندارد");
    // And the honest remediation paths.
    expect(apiError.message).toContain("دستی پر کنید");
    expect(apiError.message).toContain("ارائه‌دهندهٔ دوم");
  });

  it("the generic binding path is untouched (no false upgrade)", () => {
    const error = aiUnavailableError({ kind: "binding", model: "m", detail: "Internal server error (500)" });
    expect((error as ApiError).code).toBe("AI_UNAVAILABLE");
  });

  it("the classification is wired into runModelJson's binding catch (source pin)", () => {
    const src = readFileSync(resolve(ROOT, "src/lib/ai/run.ts"), "utf8");
    expect(src).toContain("isProviderQuotaError(detail)");
    expect(src).toContain('"quota"');
  });

  it("errors.ts carries the dedicated AI_QUOTA_EXHAUSTED code (source pin)", () => {
    const src = readFileSync(resolve(ROOT, "src/lib/ai/errors.ts"), "utf8");
    expect(src).toContain("AI_QUOTA_EXHAUSTED");
  });
});
