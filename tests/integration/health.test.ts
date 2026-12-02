/**
 * Integration — Phase D /api/health contract: honest liveness + DB probe.
 * 200 + db:"ok" when the database answers; 503 + db:"error" when it doesn't.
 * The payload carries no sensitive data (no users, emails, fingerprints).
 */
import { describe, expect, it } from "vitest";
import { buildHealthResponse, type HealthProbe } from "@/app/api/health/route";
import { db } from "@/lib/db";

describe("buildHealthResponse", () => {
  it("with the real test database answers 200 ok", async () => {
    const res = await buildHealthResponse(db as unknown as HealthProbe);
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      ok: boolean;
      service: string;
      db: string;
      rateLimitTable: string;
      checkedAt: string;
    };
    expect(body).toMatchObject({ ok: true, service: "focusos", db: "ok", rateLimitTable: "ok" });
    expect(Number.isNaN(new Date(body.checkedAt).getTime())).toBe(false);
    // No emails / user identifiers in the payload.
    expect(JSON.stringify(body)).not.toContain("@");
  });

  it("with a failing probe reports 503 with db error — never masked", async () => {
    const failing: HealthProbe = {
      $queryRaw: async () => {
        throw new Error("db down");
      },
      rateLimitWindow: { count: async () => 0 },
    };
    const res = await buildHealthResponse(failing);
    expect(res.status).toBe(503);
    const body = (await res.json()) as { ok: boolean; db: string; checkedAt: string };
    expect(body.ok).toBe(false);
    expect(body.db).toBe("error");
    expect(Number.isNaN(new Date(body.checkedAt).getTime())).toBe(false);
  });

  it("rateLimitTable reads error when the durable counter substrate fails but db works", async () => {
    const partial: HealthProbe = {
      $queryRaw: async () => [],
      rateLimitWindow: {
        count: async () => {
          throw new Error("table missing");
        },
      },
    };
    const res = await buildHealthResponse(partial);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean; db: string; rateLimitTable: string };
    expect(body.db).toBe("ok");
    expect(body.rateLimitTable).toBe("error");
  });
});
