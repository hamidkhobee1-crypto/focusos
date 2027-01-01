/**
 * Unit — Completion Register dashboard pin (source-pin style, the same
 * contract as the failure-intelligence pin). The Completion Guardian's
 * register is only real if the user can actually SEE it: the dashboard MUST
 * render the card in ALL three states (loading skeleton / error retry /
 * ready, including the honest empty register), fetch the real endpoint,
 * and expose the retry path. Removing any of these fails this test — the
 * wave-0.27.1 lesson («a card nobody sees is a card that doesn't exist»)
 * applies to this one too, from day one.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = path.resolve(__dirname, "../..");
const read = (rel: string) => readFileSync(path.join(ROOT, rel), "utf8");

describe("the completion register card can never silently vanish", () => {
  const dashboard = read("src/app/(dashboard)/dashboard/page.tsx");
  const card = read("src/components/shared/completion-register-card.tsx");

  it("the dashboard imports and renders the CompletionRegisterCard", () => {
    expect(dashboard).toContain("CompletionRegisterCard");
    expect(dashboard).toContain("<CompletionRegisterCard");
  });

  it("the card sits beside the failure mirror, NOT at the page tail", () => {
    const fiIndex = dashboard.indexOf("<FailureIntelligenceCard");
    const crIndex = dashboard.indexOf("<CompletionRegisterCard");
    // Wave 0.42.0 — the old tail anchor ({/* Next action suggestion */}) was
    // folded into the hero's primary CTA; the grid's LAST card («خلاصه مالی»)
    // is the honest tail now. The INTENT is unchanged: the register stays
    // beside the failure mirror, far from the tail.
    const tailIndex = dashboard.indexOf("خلاصه مالی");
    expect(fiIndex).toBeGreaterThan(-1);
    expect(crIndex).toBeGreaterThan(fiIndex); // right after the failure card
    expect(tailIndex - crIndex).toBeGreaterThan(200);
  });

  it("the dashboard fetches the real endpoint and exposes the retry path", () => {
    expect(dashboard).toContain('"/api/completion/register"');
    expect(dashboard).toContain("loadCompletionRegister");
    expect(dashboard).toContain("state={completionState}");
    expect(dashboard).toContain("onRetry={loadCompletionRegister}");
  });

  it("the card renders ALL THREE states — silent-null-on-error is forbidden", () => {
    expect(card).toContain('state === "loading"');
    expect(card).toContain('state === "error"');
    expect(card).toContain("تلاش دوباره");
    expect(card).toContain("دفتر ناتمام‌ها اکنون در دسترس نیست");
  });

  it("the ready card carries the derivation definition inline and an honest empty state", () => {
    expect(card).toContain("مشتقِ لحظه‌ای از ردیف‌های واقعیِ خودتان");
    expect(card).toContain("هیچ‌چیز ذخیره یا خودکار بسته نمی‌شود");
    expect(card).toContain("همهٔ حلقه‌های موجود بسته‌اند");
  });

  it("the guardian never acts: the module writes nothing — read-only by construction", () => {
    const register = read("src/modules/completion/register.ts");
    const guardian = read("src/modules/completion/guardian.ts");
    // no mutation call anywhere in the register assembly or the pure builder
    expect(register).not.toMatch(/\.(create|update|delete|upsert|updateMany|deleteMany)\(/);
    expect(guardian).not.toMatch(/\.(create|update|delete|upsert|updateMany|deleteMany)\(/);
    // and it never asks a model to think — no AI call
    expect(register).not.toContain("generateText");
    expect(register).not.toContain("runAI");
  });
});
