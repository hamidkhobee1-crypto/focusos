import { describe, expect, it } from "vitest";
import {
  capDetail,
  classifyAiStatus,
  recordAiOutcome,
  shapeAiStatus,
  type AggRow,
} from "@/lib/ai/health";

/**
 * Audit §4 regression lock: the AI health ledger exists, records bounded and
 * scrubbed facts only, and shapes the /api/ai/status payload honestly
 * (no keys, no base URLs, tokens only when the provider reports them).
 */

describe("classifyAiStatus", () => {
  it("maps timeout-flavoured failures to TIMEOUT", () => {
    expect(classifyAiStatus("request timed out after 30000ms")).toBe("TIMEOUT");
    expect(classifyAiStatus("AbortError: The operation was aborted")).toBe("TIMEOUT");
    expect(classifyAiStatus("deadline exceeded")).toBe("TIMEOUT");
  });

  it("maps everything else to ERROR and empty text too", () => {
    expect(classifyAiStatus("status:502")).toBe("ERROR");
    expect(classifyAiStatus(null)).toBe("ERROR");
    expect(classifyAiStatus(undefined)).toBe("ERROR");
  });
});

describe("capDetail — the ledger never stores payloads or long traces", () => {
  it("flattens whitespace and caps the length", () => {
    const long = "x".repeat(500);
    expect(capDetail(`  ${long}  `)).toHaveLength(300);
    expect(capDetail("a\n\nb\t\tc")).toBe("a b c");
  });

  it("keeps null null", () => {
    expect(capDetail(null)).toBeNull();
    expect(capDetail(undefined)).toBeNull();
  });
});

describe("recordAiOutcome — bounded, best-effort, user-scoped", () => {
  it("skips guest calls entirely (no honest owner — no row)", async () => {
    const writes: unknown[] = [];
    await recordAiOutcome(
      { endpoint: "assistant", userId: null },
      { status: "OK", model: "m" },
      async (data) => {
        writes.push(data);
      }
    );
    expect(writes).toHaveLength(0);
  });

  it("writes the exact scrubbed row for an authenticated call", async () => {
    const writes: unknown[] = [];
    await recordAiOutcome(
      { endpoint: "opportunities/radar", userId: "u1", role: "ANALYST" },
      {
        status: "ERROR",
        model: "m1",
        latencyMs: 4210,
        error: "json:bad_json:\n  multi   line   trace",
      },
      async (data) => {
        writes.push(data);
      }
    );
    expect(writes).toEqual([
      {
        userId: "u1",
        role: "ANALYST",
        endpoint: "opportunities/radar",
        status: "ERROR",
        model: "m1",
        latencyMs: 4210,
        tokensIn: null,
        tokensOut: null,
        error: "json:bad_json: multi line trace",
      },
    ]);
  });

  it("swallows writer failures — telemetry never breaks the AI path", async () => {
    await expect(
      recordAiOutcome(
        { endpoint: "assistant", userId: "u1" },
        { status: "OK" },
        async () => {
          throw new Error("db down");
        }
      )
    ).resolves.toBeUndefined();
  });
});

describe("shapeAiStatus — honest aggregation", () => {
  const groups: AggRow[] = [
    {
      status: "OK",
      _count: { status: 6 },
      _avg: { latencyMs: 500 },
      _sum: { tokensIn: 1200, tokensOut: 340 },
    },
    {
      status: "ERROR",
      _count: { status: 2 },
      _avg: { latencyMs: 300 },
      _sum: { tokensIn: 50, tokensOut: null },
    },
    {
      status: "TIMEOUT",
      _count: { status: 1 },
      _avg: { latencyMs: null },
      _sum: { tokensIn: null, tokensOut: null },
    },
  ];

  it("aggregates counts, ok-only latency and token sums", () => {
    const payload = shapeAiStatus({
      workersAiConfigured: true,
      openaiCompatibleConfigured: false,
      openaiCompatibleModel: null,
      lastSuccess: null,
      lastError: null,
      groups,
      rateLimitTable: "ok",
    });
    expect(payload.window24h).toEqual({
      total: 9,
      ok: 6,
      error: 2,
      timeout: 1,
      avgLatencyMs: 500,
      tokensIn: 1250,
      tokensOut: 340,
    });
    expect(payload.providers).toEqual({
      workersAi: { configured: true },
      openaiCompatible: { configured: false, model: null },
    });
    // No secrets anywhere in the payload.
    const serialized = JSON.stringify(payload);
    expect(serialized).not.toContain("API_KEY");
    expect(serialized).not.toContain("AI_API_BASE");
  });

  it("with no rows at all answers honest zeros and nulls", () => {
    const payload = shapeAiStatus({
      workersAiConfigured: false,
      openaiCompatibleConfigured: false,
      openaiCompatibleModel: null,
      lastSuccess: null,
      lastError: null,
      groups: [],
      rateLimitTable: "error",
    });
    expect(payload.window24h).toEqual({
      total: 0,
      ok: 0,
      error: 0,
      timeout: 0,
      avgLatencyMs: null,
      tokensIn: null,
      tokensOut: null,
    });
    expect(payload.rateLimitTable).toBe("error");
    expect(payload.lastSuccess).toBeNull();
    expect(payload.lastError).toBeNull();
  });

  it("never exposes the secondary model id when the provider is unconfigured", () => {
    const payload = shapeAiStatus({
      workersAiConfigured: false,
      openaiCompatibleConfigured: false,
      openaiCompatibleModel: "secret-model-id",
      lastSuccess: null,
      lastError: null,
      groups: [],
      rateLimitTable: "ok",
    });
    expect(payload.providers.openaiCompatible.model).toBeNull();
  });
});
