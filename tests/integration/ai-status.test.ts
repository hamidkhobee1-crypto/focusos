import { hashPassword } from "@/lib/auth/password";
import { db } from "@/lib/db";
import { aggregateAiStatus } from "@/lib/ai/health";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

/**
 * Audit §4 integration — /api/ai/status aggregates REAL AIRequest rows:
 * last success / last error / 24h window. Seeded here end-to-end against the
 * per-worker test database.
 */

let userId: string;
const NOW = Date.now();
const HOUR = 3_600_000;

beforeAll(async () => {
  const user = await db.user.create({
    data: {
      email: `ai-status-${NOW}@focusos.local`,
      name: "AI Status Test",
      passwordHash: await hashPassword("Password123"),
      settings: { create: {} },
    },
  });
  userId = user.id;
  await db.aIRequest.createMany({
    data: [
      {
        userId,
        role: "EXECUTOR",
        endpoint: "assistant",
        status: "OK",
        model: "test-model-a",
        latencyMs: 800,
        tokensIn: 100,
        tokensOut: 40,
        createdAt: new Date(NOW - 3 * HOUR),
      },
      {
        userId,
        role: "ANALYST",
        endpoint: "opportunities/radar",
        status: "OK",
        model: "test-model-b",
        latencyMs: 1600,
        tokensIn: 300,
        tokensOut: 120,
        createdAt: new Date(NOW - 1 * HOUR),
      },
      {
        userId,
        role: "ANALYST",
        endpoint: "ideas/intake",
        status: "ERROR",
        model: "test-model-a",
        latencyMs: 5000,
        error: "json:bad_json:unparseable head",
        createdAt: new Date(NOW - 2 * HOUR),
      },
    ],
  });
});

afterAll(async () => {
  await db.aIRequest.deleteMany({ where: { userId } });
  await db.user.delete({ where: { id: userId } });
});

describe("aggregateAiStatus over seeded rows", () => {
  it("picks the newest success and the newest failure honestly", async () => {
    const status = await aggregateAiStatus({
      workersAiConfigured: true,
      openaiCompatibleConfigured: false,
      openaiCompatibleModel: null,
      rateLimitTable: "ok",
    });
    expect(status.lastSuccess?.endpoint).toBe("opportunities/radar");
    expect(status.lastSuccess?.model).toBe("test-model-b");
    expect(status.lastSuccess?.latencyMs).toBe(1600);
    expect(status.lastError?.endpoint).toBe("ideas/intake");
    expect(status.lastError?.status).toBe("ERROR");
    expect(status.lastError?.error).toContain("json:bad_json");
  });

  it("aggregates the 24h window across users", async () => {
    const status = await aggregateAiStatus({
      workersAiConfigured: true,
      openaiCompatibleConfigured: false,
      openaiCompatibleModel: null,
      rateLimitTable: "ok",
    });
    expect(status.window24h.total).toBeGreaterThanOrEqual(3);
    expect(status.window24h.ok).toBeGreaterThanOrEqual(2);
    expect(status.window24h.error).toBeGreaterThanOrEqual(1);
    expect(status.window24h.avgLatencyMs).toBeGreaterThan(0);
    // Token sums only when providers report them — these rows did.
    expect(status.window24h.tokensIn).toBeGreaterThanOrEqual(400);
    // The payload never carries user identifiers or secrets.
    const serialized = JSON.stringify(status);
    expect(serialized).not.toContain("@focusos.local");
    expect(serialized).not.toContain("AI_API_KEY");
  });
});
