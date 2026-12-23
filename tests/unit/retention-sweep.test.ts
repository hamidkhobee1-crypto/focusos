/**
 * Unit — retention sweep contract (summary shape, disable flags, batching,
 * audit row) with injected fakes, plus the worker topology pin (the cron
 * scheduled handler runs the retention phase alongside the two sweeps).
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { runRetentionSweep, retentionTargetsFromEnv } from "@/modules/retention/sweep";

const ROOT = resolve(__dirname, "../..");

describe("retention targets from env", () => {
  it("defaults: 7 / 90 / 90 days", () => {
    const previous = { ...process.env };
    for (const key of ["RETENTION_RATE_LIMIT_DAYS", "RETENTION_AI_REQUEST_DAYS", "RETENTION_NOTIFICATION_DAYS"]) {
      delete process.env[key];
    }
    expect(retentionTargetsFromEnv()).toEqual({ rateLimitDays: 7, aiRequestDays: 90, notificationDays: 90 });
    process.env = previous;
  });

  it("env overrides win; garbage falls back to the default; negatives fall back too", () => {
    const previous = process.env.RETENTION_AI_REQUEST_DAYS;
    process.env.RETENTION_AI_REQUEST_DAYS = "30";
    expect(retentionTargetsFromEnv().aiRequestDays).toBe(30);
    process.env.RETENTION_AI_REQUEST_DAYS = "not-a-number";
    expect(retentionTargetsFromEnv().aiRequestDays).toBe(90);
    process.env.RETENTION_AI_REQUEST_DAYS = "-4";
    expect(retentionTargetsFromEnv().aiRequestDays).toBe(90);
    if (previous === undefined) delete process.env.RETENTION_AI_REQUEST_DAYS;
    else process.env.RETENTION_AI_REQUEST_DAYS = previous;
  });

  it("0 means keep forever — honest disabled, not a fake zero deletion", async () => {
    let purged = 0;
    const summary = await runRetentionSweep({
      targets: { rateLimitDays: 0, aiRequestDays: 0, notificationDays: 0 },
      purgeRateLimit: async () => {
        purged += 1;
        return { deleted: 5, batches: 1 };
      },
      purgeAIRequest: async () => ({ deleted: 0, batches: 0 }),
      purgeNotification: async () => ({ deleted: 0, batches: 0 }),
    });
    expect(purged).toBe(0); // no purge call was made at all
    for (const t of summary.targets) {
      expect(t.enabled).toBe(false);
    }
    expect(summary.totalDeleted).toBe(0);
  });
});

describe("retention summary + audit contract", () => {
  it("reports per-target deleted counts and totals verbatim", async () => {
    const summary = await runRetentionSweep({
      now: new Date("2026-12-15T05:30:00.000Z"),
      targets: { rateLimitDays: 7, aiRequestDays: 90, notificationDays: 90 },
      purgeRateLimit: async () => ({ deleted: 12, batches: 1 }),
      purgeAIRequest: async () => ({ deleted: 340, batches: 2 }),
      purgeNotification: async () => ({ deleted: 3, batches: 1 }),
    });
    expect(summary.totalDeleted).toBe(355);
    expect(summary.batches).toBe(4);
    expect(summary.targets).toEqual([
      { target: "RateLimitWindow", enabled: true, cutoffDays: 7, deleted: 12 },
      { target: "AIRequest", enabled: true, cutoffDays: 90, deleted: 340 },
      { target: "Notification(read)", enabled: true, cutoffDays: 90, deleted: 3 },
    ]);
  });

  it("writeAudit wrote the retention.sweep summary (integration DB)", async () => {
    const { db } = await import("@/lib/db");
    const before = await db.auditLog.count({ where: { action: "retention.sweep" } });
    await runRetentionSweep({
      targets: { rateLimitDays: 7, aiRequestDays: 90, notificationDays: 90 },
      purgeRateLimit: async () => ({ deleted: 1, batches: 1 }),
      purgeAIRequest: async () => ({ deleted: 2, batches: 1 }),
      purgeNotification: async () => ({ deleted: 3, batches: 1 }),
    });
    const rows = await db.auditLog.findMany({ where: { action: "retention.sweep" } });
    expect(rows.length).toBe(before + 1);
    const meta = JSON.parse(rows[rows.length - 1]!.meta);
    expect(meta.totalDeleted).toBe(6);
  });
});

describe("worker topology pin", () => {
  it("the scheduled handler runs the retention phase with the shared secret gate", () => {
    const src = readFileSync(resolve(ROOT, "worker.ts"), "utf8");
    expect(src).toContain('const RETENTION_SWEEP_PATH = "/api/retention/sweep";');
    expect(src).toContain('"retention-sweep"');
    // All three phases ride the ONE secret gate.
    const phaseCalls = src.match(/await runHeartbeatPhase\(/g) ?? [];
    expect(phaseCalls.length).toBe(3);
    const route = readFileSync(resolve(ROOT, "src/app/api/retention/sweep/route.ts"), "utf8");
    expect(route).toContain("sweepSecretMatches");
    expect(route).toContain("SWEEP_SECRET_HEADER");
    // Rate-limited like its sibling scheduled routes (the mutation pin).
    expect(route).toContain("rateLimit");
  });
});
