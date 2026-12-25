import { afterEach, describe, expect, it, vi } from "vitest";
import {
  sendPasswordResetEmail,
  EmailNotConfiguredError,
  EmailDeliveryError,
  toFaDigits,
} from "@/lib/mail";
import { emailConfigured } from "@/lib/env";

/**
 * Wave 0.28.0 — the email channel's honest three-state contract:
 *  1. no RESEND_API_KEY → EmailNotConfiguredError BEFORE any network call;
 *  2. provider failure (HTTP error or network throw) → EmailDeliveryError;
 *  3. delivered → resolves, and the copy states the expiry in PERSIAN digits
 *     (the reader's number system) plus the single-use rule.
 * fetch is stubbed — no test ever touches the real provider.
 */
afterEach(() => {
  vi.unstubAllGlobals();
  delete process.env.RESEND_API_KEY;
  delete process.env.RESEND_FROM;
});

describe("email channel three-state contract", () => {
  it("state 1 — no key: EmailNotConfiguredError, zero network calls", async () => {
    delete process.env.RESEND_API_KEY;
    expect(emailConfigured()).toBe(false);
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    await expect(
      sendPasswordResetEmail({ to: "u@example.com", resetUrl: "http://localhost/reset?token=x", expiresInMinutes: 30 })
    ).rejects.toBeInstanceOf(EmailNotConfiguredError);
    expect(fetchSpy).not.toHaveBeenCalled(); // nothing was ever attempted
  });

  it("state 2a — provider HTTP failure: EmailDeliveryError with the status", async () => {
    process.env.RESEND_API_KEY = "test-key";
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("{\"message\":\"quota\"}", { status: 500 }))
    );
    await expect(
      sendPasswordResetEmail({ to: "u@example.com", resetUrl: "http://localhost/reset?token=x", expiresInMinutes: 30 })
    ).rejects.toSatisfy((e: unknown) => e instanceof EmailDeliveryError && e.message.includes("500"));
  });

  it("state 2b — network throw: EmailDeliveryError (never an unclassified error)", async () => {
    process.env.RESEND_API_KEY = "test-key";
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("socket hang up"); }));
    await expect(
      sendPasswordResetEmail({ to: "u@example.com", resetUrl: "http://localhost/reset?token=x", expiresInMinutes: 30 })
    ).rejects.toBeInstanceOf(EmailDeliveryError);
  });

  it("state 3 — delivered: Persian-digit expiry, single-use rule, /reset?token link in the body", async () => {
    process.env.RESEND_API_KEY = "test-key";
    let captured: { to?: string; subject?: string; text?: string; html?: string } = {};
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init?: RequestInit) => {
        const body = JSON.parse(String(init?.body ?? "{}")) as { to: string; subject: string; text: string; html: string };
        captured = body;
        return new Response("{\"id\":\"m-1\"}", { status: 200 });
      })
    );
    await expect(
      sendPasswordResetEmail({ to: "user@example.com", resetUrl: "https://focusos.test/reset?token=abc123", expiresInMinutes: 30 })
    ).resolves.toBeUndefined();
    expect(captured.to).toBe("user@example.com");
    expect(captured.subject).toContain("بازیابی");
    // The TTL is written in the READER's digits: ۳۰, never a bare 30.
    expect(captured.text).toContain("۳۰");
    expect(captured.text).toContain("فقط یک بار");
    expect(captured.text).toContain("/reset?token=abc123");
    expect(captured.html).toContain("https://focusos.test/reset?token=abc123");
  });

  it("TTL formatter converts to Persian digits (the fixed email bug class)", () => {
    expect(toFaDigits(30)).toBe("۳۰");
    expect(toFaDigits("1800s")).toBe("۱۸۰۰s");
    expect(toFaDigits("plain")).toBe("plain");
  });

  it("emailConfigured() reads the env at CALL time (test/rotation honest)", () => {
    expect(emailConfigured()).toBe(false);
    process.env.RESEND_API_KEY = " mid-run-key ";
    expect(emailConfigured()).toBe(true); // trimmed, no module-load snapshot
  });
});
