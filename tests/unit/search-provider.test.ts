import { describe, expect, it, vi } from "vitest";
import {
  redactSearchSecret,
  resolveSearchProvider,
  webSearch,
  type SearchProviderConfig,
} from "@/lib/search/provider";

const CONFIG: SearchProviderConfig = {
  base: "https://api.search.example.com/res/v1",
  apiKey: "brave-super-secret-123",
  count: 10,
};

function braveResponse(results: unknown): Response {
  return new Response(
    JSON.stringify({ web: { results } }),
    { status: 200, headers: { "content-type": "application/json" } }
  );
}

describe("resolveSearchProvider", () => {
  it("activates only with base + key over https", () => {
    expect(
      resolveSearchProvider({ SEARCH_API_BASE: "https://api.x.com/res/v1", SEARCH_API_KEY: "k" })
    ).toEqual({ base: "https://api.x.com/res/v1", apiKey: "k", count: 10 });
    expect(resolveSearchProvider({ SEARCH_API_BASE: "https://api.x.com/res/v1" })).toBeNull();
    expect(
      resolveSearchProvider({ SEARCH_API_BASE: "http://insecure.com/res/v1", SEARCH_API_KEY: "k" })
    ).toBeNull();
    // Loopback exception — http never leaves the machine (local dev/smoke).
    expect(
      resolveSearchProvider({ SEARCH_API_BASE: "http://localhost:9/v1", SEARCH_API_KEY: "k" })
    ).toEqual({ base: "http://localhost:9/v1", apiKey: "k", count: 10 });
    expect(resolveSearchProvider({})).toBeNull();
    expect(resolveSearchProvider(null)).toBeNull();
    expect(resolveSearchProvider(undefined)).toBeNull();
  });

  it("trims the base and clamps count into 1..20", () => {
    expect(
      resolveSearchProvider({
        SEARCH_API_BASE: "https://api.x.com/res/v1///",
        SEARCH_API_KEY: " k ",
        SEARCH_API_COUNT: "25",
      })
    ).toEqual({ base: "https://api.x.com/res/v1", apiKey: "k", count: 20 });
    expect(
      resolveSearchProvider({ SEARCH_API_BASE: "https://api.x.com", SEARCH_API_KEY: "k", SEARCH_API_COUNT: "0" })
      ?.count
    ).toBe(1);
    expect(
      resolveSearchProvider({ SEARCH_API_BASE: "https://api.x.com", SEARCH_API_KEY: "k", SEARCH_API_COUNT: "abc" })
      ?.count
    ).toBe(10);
  });
});

describe("webSearch", () => {
  it("maps real results and sends the key only in the token header", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      braveResponse([
        { title: "فرصت واقعی", url: "https://example.com/a", description: "توضیح" },
        { title: "بدون توضیح", url: "https://example.com/b" },
        { url: "https://example.com/c" }, // no title → filtered out
      ])
    );
    const result = await webSearch(CONFIG, "تست جست‌وجو", fetchMock as unknown as typeof fetch);
    if ("failure" in result) throw new Error("expected results");
    expect(result.results).toEqual([
      { title: "فرصت واقعی", url: "https://example.com/a", snippet: "توضیح" },
      { title: "بدون توضیح", url: "https://example.com/b", snippet: "" },
    ]);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(String(url)).toContain("/web/search?q=");
    expect(String(url)).toContain(encodeURIComponent("تست جست‌وجو"));
    expect(String(url)).toContain("count=10");
    // The key travels ONLY in the token header, never in the URL or body.
    expect((init.headers as Record<string, string>)["x-subscription-token"]).toBe(
      "brave-super-secret-123"
    );
    expect(String(url)).not.toContain("brave-super-secret-123");
  });

  it("reports http failures without leaking the key", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response("denied", { status: 401 }));
    const result = await webSearch(CONFIG, "q", fetchMock as unknown as typeof fetch);
    expect(result).toEqual({ failure: { kind: "http", detail: "status:401" } });
  });

  it("missing web.results shape is bad_output", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(new Response(JSON.stringify({ organic: [] }), { status: 200 }));
    const result = await webSearch(CONFIG, "q", fetchMock as unknown as typeof fetch);
    expect(result).toEqual({ failure: { kind: "bad_output", detail: "missing-web-results" } });
  });

  it("network errors become redacted http failures", async () => {
    const fetchMock = vi
      .fn()
      .mockRejectedValue(new Error("fetch failed with brave-super-secret-123 in path"));
    const result = await webSearch(CONFIG, "q", fetchMock as unknown as typeof fetch);
    if ("results" in result) throw new Error("expected failure");
    expect(result.failure.kind).toBe("http");
    expect(result.failure.detail).not.toContain("brave-super-secret-123");
    expect(result.failure.detail).toContain("***");
  });
});

describe("redactSearchSecret", () => {
  it("replaces key occurrences with *** and is safe without config", () => {
    expect(redactSearchSecret("x brave-super-secret-123 y", CONFIG)).toBe("x *** y");
    expect(redactSearchSecret("anything", null)).toBe("anything");
  });
});
