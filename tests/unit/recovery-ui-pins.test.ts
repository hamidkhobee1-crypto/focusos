import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { VOICE_GUIDE_CLIPS } from "@/lib/voice-guide-clips";

/**
 * Wave 0.28.0 — source pins for the password-recovery wave (the
 * api-rate-limits.test.ts pattern): the security-critical lines are pinned
 * as SOURCE TEXT so a refactor that silently drops them fails CI, not the
 * user. Each pin points at the exact file and the exact invariant.
 */
const ROOT = path.resolve(__dirname, "../..");
const read = (rel: string): string => readFileSync(path.join(ROOT, rel), "utf8");

const FORGOT = read("src/app/api/auth/password/forgot/route.ts");
const RESET = read("src/app/api/auth/password/reset/route.ts");
const CODES = read("src/app/api/auth/recovery-codes/route.ts");
const MIDDLEWARE = read("src/middleware.ts");
const LOGIN = read("src/app/(auth)/login/page.tsx");
const FORGOT_PAGE = read("src/app/(auth)/forgot/page.tsx");
const RESET_PAGE = read("src/app/(auth)/reset/page.tsx");
const SETTINGS = read("src/app/(dashboard)/settings/sections/settings-main.tsx");
const CLIPS = read("src/lib/voice-guide-clips.ts");

const num = (src: string, name: string): number =>
  Number(src.match(new RegExp(`${name}:\\s*([\\d_]+)`))?.[1]?.replaceAll("_", "") ?? "0");

describe("password-recovery source pins (wave 0.28.0)", () => {
  it("the three new surfaces keep their documented rate limits", () => {
    expect(FORGOT).toContain('key: "auth:password-forgot"');
    expect(num(FORGOT, "max")).toBe(5); // 5 / 15 min per IP
    expect(RESET).toContain('key: "auth:password-reset"');
    expect(num(RESET, "max")).toBe(10); // 10 / 15 min per IP
    expect(CODES).toContain('key: "auth:recovery-codes-generate"');
    expect(CODES).toContain('key: "auth:recovery-codes-revoke"');
    expect(CODES.match(/max: 5/g)?.length).toBe(2); // both mutations 5 / 15 min
    for (const src of [FORGOT, RESET, CODES]) expect(num(src, "windowMs")).toBe(900_000);
  });

  it("the reset route revokes every old session: sessionVersion increment is IN the update", () => {
    expect(RESET).toContain("sessionVersion: { increment: 1 }");
    expect(RESET).toContain("signSession(updated.id, updated.sessionVersion)");
    expect(RESET).toContain("autoLogin: true");
  });

  it("both consumption paths are ATOMIC (conditional updateMany, not find-then-update)", () => {
    // token: validity restated in the WHERE — replay/expiry/race all lose it
    expect(RESET).toMatch(/updateMany\(\{[\s\S]*?usedAt: null,[\s\S]*?expiresAt: \{ gt: new Date\(\) \}/);
    expect(RESET).toContain("consumed.count === 0");
    // code: same pattern inside the forgot route
    expect(FORGOT).toMatch(/recoveryCode\.updateMany\(\{[\s\S]*?usedAt: null/);
    expect(FORGOT).toContain("consumed.count === 0");
  });

  it("the forgot route answers 503 EMAIL_NOT_CONFIGURED BEFORE touching the database", () => {
    const configuredIdx = FORGOT.indexOf("emailConfigured()");
    const dbIdx = FORGOT.indexOf("db.user.findUnique");
    expect(configuredIdx).toBeGreaterThan(-1);
    expect(dbIdx).toBeGreaterThan(configuredIdx); // config-first: no rows, no probes
    expect(FORGOT).toContain("EMAIL_NOT_CONFIGURED");
    expect(FORGOT).toContain("EMAIL_SEND_FAILED");
    expect(FORGOT).toContain("deleteMany({ where: { tokenHash } })"); // dead row cleanup
  });

  it("raw tokens are hashed before persistence — SHA-256 is the only stored form", () => {
    expect(RESET).toContain("hashResetToken(body.token)");
    expect(FORGOT).toContain("const tokenHash = await hashResetToken(rawToken)");
    // the raw token value is never a Prisma `data` field
    expect(RESET).not.toMatch(/data:\s*\{[^}]*token: body\.token/);
  });

  it("middleware treats /forgot and /reset as auth pages; login links to /forgot", () => {
    expect(MIDDLEWARE).toContain('"/forgot"');
    expect(MIDDLEWARE).toContain('"/reset"');
    expect(LOGIN).toContain('href="/forgot"');
    expect(LOGIN).toContain("فراموشی گذرواژه؟");
  });

  it("the forgot page: code-mode toggle + Persian-digit folding + voice guide", () => {
    expect(FORGOT_PAGE).toContain("کد بازیابی دارم");
    expect(FORGOT_PAGE).toContain("normalizeDigits");
    expect(FORGOT_PAGE).toContain('clip="forgot"');
    // the code path hands off to /reset with the server-issued token
    expect(FORGOT_PAGE).toContain("/reset?token=");
  });

  it("the reset page: honest dead-end without a token", () => {
    expect(RESET_PAGE).toContain("if (!token)");
    expect(RESET_PAGE).toContain("لینک بازیابی یافت نشد");
    expect(RESET_PAGE).toContain('clip="reset"');
  });

  it("the settings card: codes shown ONCE, TXT download, two-step revocation, counts-only status", () => {
    expect(SETTINGS).toContain("این کدها فقط همین یک بار نمایش داده می‌شوند");
    expect(SETTINGS).toContain("downloadRecoveryTxt");
    expect(SETTINGS).toContain('clip="recovery-codes"');
    expect(SETTINGS).toContain('"/api/auth/recovery-codes", {');
    expect(SETTINGS).toContain("باطل‌کردن همهٔ کدهای بازیابی");
    expect(SETTINGS).toContain("destructive");
    // status comes from the counts API — never from any stored plaintext
    expect(SETTINGS).toContain("used: number; unused: number");
  });

  it("every auth.* action the routes write has a Persian label in the audit viewer", () => {
    const written = new Set<string>();
    for (const src of [FORGOT, RESET, CODES]) {
      for (const m of src.matchAll(/action:\s*"(auth\.[a-z_]+)"/g)) written.add(m[1]!);
    }
    // 7 new actions, all translated — unknown ones would render raw forever
    expect(written.size).toBe(7);
    for (const action of written) {
      expect(SETTINGS).toContain(`"${action}":`);
    }
  });

  it("the three new voice clips are declared and transcript-backed", () => {
    for (const clip of ["forgot", "reset", "recovery-codes"]) {
      expect(VOICE_GUIDE_CLIPS).toContain(clip as (typeof VOICE_GUIDE_CLIPS)[number]);
      expect(CLIPS).toContain(`"${clip}"`);
    }
  });
});
