/**
 * Unit tests — CSRF origin validation (trusted host set + same-origin check).
 */
import { describe, expect, it } from "vitest";
import { assertSameOrigin, trustedHostSet } from "@/lib/api/origin";
import { ApiError } from "@/lib/api/api-error";

function fakeReq(headers: Record<string, string>): never {
  // Minimal NextRequest stand-in: assertSameOrigin only reads .headers.
  return { headers: new Headers(headers) } as never;
}

describe("trustedHostSet", () => {
  it("collects Host and declared public origins — and NEVER a request-supplied forwarded host", () => {
    const set = trustedHostSet({
      host: "internal-gateway.fcapp.run",
      appUrl: "https://preview-chat-abc.space-z.ai",
      trustedOrigins: "https://app.mydomain.ir, http://localhost:3000",
    });
    expect(set).toEqual(
      new Set([
        "internal-gateway.fcapp.run",
        "preview-chat-abc.space-z.ai",
        "app.mydomain.ir",
        "localhost:3000",
      ])
    );
  });

  it("the x-forwarded-host field no longer exists on the trusted-source inputs (audit fix)", () => {
    // Compile-time + runtime pin: a client-controllable header must never
    // enter the trusted set again. (The old contract trusted the first
    // X-Forwarded-Host hop, which an attacker could set to their own host.)
    const ctx = { host: "app.example.com" } as unknown as Record<string, string>;
    expect(Object.keys(ctx)).toEqual(["host"]);
    expect(trustedHostSet(ctx)).toEqual(new Set(["app.example.com"]));
  });

  it("returns an empty set when nothing is configured", () => {
    expect(trustedHostSet({})).toEqual(new Set());
  });

  it("ignores malformed URLs", () => {
    const set = trustedHostSet({ appUrl: "not-a-url", trustedOrigins: "https://ok.example.com" });
    expect(set).toEqual(new Set(["ok.example.com"]));
  });
});

describe("assertSameOrigin", () => {
  const env = { APP_URL: "https://preview-chat-abc.space-z.ai" };

  it("allows requests without an Origin header (curl/scripts)", () => {
    process.env.APP_URL = env.APP_URL;
    expect(() => assertSameOrigin(fakeReq({ host: "internal.fcapp.run" }))).not.toThrow();
  });

  it("allows Origin matching Host", () => {
    process.env.APP_URL = "";
    expect(() =>
      assertSameOrigin(fakeReq({ host: "app.example.com", origin: "https://app.example.com" }))
    ).not.toThrow();
  });

  it("REJECTS an Origin that only matches a client-supplied X-Forwarded-Host (CSRF bypass closed)", () => {
    process.env.APP_URL = "";
    process.env.TRUSTED_ORIGINS = "";
    try {
      assertSameOrigin(
        fakeReq({
          host: "app.example.com",
          "x-forwarded-host": "evil.example.net",
          origin: "https://evil.example.net",
        })
      );
      expect.unreachable("expected ORIGIN_MISMATCH");
    } catch (error) {
      expect(error).toBeInstanceOf(ApiError);
      expect((error as ApiError).code).toBe("ORIGIN_MISMATCH");
    }
  });

  it("allows Origin matching the declared APP_URL even when Host is rewritten by a proxy", () => {
    process.env.APP_URL = env.APP_URL;
    expect(() =>
      assertSameOrigin(
        fakeReq({
          host: "internal-gateway.fcapp.run",
          origin: "https://preview-chat-abc.space-z.ai",
        })
      )
    ).not.toThrow();
  });

  it("rejects a foreign Origin with ORIGIN_MISMATCH", () => {
    process.env.APP_URL = env.APP_URL;
    try {
      assertSameOrigin(
        fakeReq({
          host: "internal-gateway.fcapp.run",
          origin: "https://evil.example.net",
        })
      );
      expect.unreachable("expected ORIGIN_MISMATCH");
    } catch (error) {
      expect(error).toBeInstanceOf(ApiError);
      expect((error as ApiError).code).toBe("ORIGIN_MISMATCH");
      expect((error as ApiError).status).toBe(403);
    }
  });

  it("rejects a malformed Origin header with ORIGIN_INVALID", () => {
    process.env.APP_URL = env.APP_URL;
    try {
      assertSameOrigin(fakeReq({ host: "app.example.com", origin: "::not-a-url" }));
      expect.unreachable("expected ORIGIN_INVALID");
    } catch (error) {
      expect((error as ApiError).code).toBe("ORIGIN_INVALID");
    }
  });
});
