import { describe, expect, it, vi } from "vitest";
import {
  httpProviderChat,
  redactSecret,
  resolveHttpProvider,
  type HttpProviderConfig,
} from "@/lib/ai/provider";

const CONFIG: HttpProviderConfig = {
  base: "https://api.example.com/v1",
  apiKey: "sk-super-secret-123",
  model: "test-model",
};

function okResponse(content: string): Response {
  return new Response(
    JSON.stringify({ choices: [{ message: { content } }] }),
    { status: 200, headers: { "content-type": "application/json" } }
  );
}

describe("resolveHttpProvider", () => {
  it("activates only when base, key and model are all present over https", () => {
    expect(
      resolveHttpProvider({ AI_API_BASE: "https://api.x.com/v1", AI_API_KEY: "k", AI_API_MODEL: "m" })
    ).toEqual({ base: "https://api.x.com/v1", apiKey: "k", model: "m" });
    expect(resolveHttpProvider({ AI_API_BASE: "https://api.x.com/v1", AI_API_KEY: "k" })).toBeNull();
    expect(resolveHttpProvider({ AI_API_BASE: "http://insecure.com/v1", AI_API_KEY: "k", AI_API_MODEL: "m" })).toBeNull();
    // Loopback exception — http never leaves the machine (local dev/smoke).
    expect(
      resolveHttpProvider({ AI_API_BASE: "http://127.0.0.1:8787/v1", AI_API_KEY: "k", AI_API_MODEL: "m" })
    ).toEqual({ base: "http://127.0.0.1:8787/v1", apiKey: "k", model: "m" });
    expect(resolveHttpProvider({})).toBeNull();
    expect(resolveHttpProvider(null)).toBeNull();
    expect(resolveHttpProvider(undefined)).toBeNull();
  });

  it("trims values and strips trailing slashes from the base", () => {
    expect(
      resolveHttpProvider({ AI_API_BASE: "https://api.x.com/v1///", AI_API_KEY: " k ", AI_API_MODEL: " m " })
    ).toEqual({ base: "https://api.x.com/v1", apiKey: "k", model: "m" });
  });
});

describe("httpProviderChat", () => {
  it("returns the model text on a valid chat completion", async () => {
    const fetchMock = vi.fn().mockResolvedValue(okResponse("سلام! پاسخ مدل."));
    const result = await httpProviderChat(CONFIG, [{ role: "user", content: "سلام" }], {
      maxTokens: 100,
      temperature: 0.3,
    }, fetchMock as unknown as typeof fetch);
    expect(result).toEqual({ text: "سلام! پاسخ مدل.", model: "test-model" });
    // The key travels ONLY in the authorization header, never in the body.
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect((init.headers as Record<string, string>).authorization).toBe("Bearer sk-super-secret-123");
    expect(String(init.body)).not.toContain("sk-super-secret-123");
    expect(String(init.body)).toContain("test-model");
  });

  it("reports http failures without leaking the key or payload", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response("denied", { status: 401 }));
    const result = await httpProviderChat(CONFIG, [{ role: "user", content: "سلام" }], {
      maxTokens: 100,
      temperature: 0.3,
    }, fetchMock as unknown as typeof fetch);
    expect(result).toEqual({ failure: { kind: "http", detail: "status:401" } });
  });

  it("reports empty content as bad_output", async () => {
    const fetchMock = vi.fn().mockResolvedValue(okResponse("   "));
    const result = await httpProviderChat(CONFIG, [], { maxTokens: 10, temperature: 0 }, fetchMock as unknown as typeof fetch);
    expect(result).toEqual({ failure: { kind: "bad_output", detail: "empty-content" } });
  });

  it("network errors become http failures with redacted detail", async () => {
    const fetchMock = vi.fn().mockRejectedValue(new Error("fetch failed with sk-super-secret-123 in path"));
    const result = await httpProviderChat(CONFIG, [], { maxTokens: 10, temperature: 0 }, fetchMock as unknown as typeof fetch);
    if ("text" in result) throw new Error("expected failure");
    expect(result.failure.kind).toBe("http");
    expect(result.failure.detail).not.toContain("sk-super-secret-123");
    expect(result.failure.detail).toContain("***");
  });

  it("malformed JSON body becomes bad_output", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response("not json", { status: 200 }));
    const result = await httpProviderChat(CONFIG, [], { maxTokens: 10, temperature: 0 }, fetchMock as unknown as typeof fetch);
    expect(result).toEqual({ failure: { kind: "bad_output", detail: "empty-content" } });
  });
});

describe("redactSecret", () => {
  it("replaces key occurrences with *** and is safe without config", () => {
    expect(redactSecret("x sk-super-secret-123 y", CONFIG)).toBe("x *** y");
    expect(redactSecret("anything", null)).toBe("anything");
  });
});
