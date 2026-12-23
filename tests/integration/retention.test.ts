/**
 * Integration — the retention sweep against the REAL database: old rows are
 * purged in bounded batches, fresh rows and protected rows survive, and the
 * three unbounded-growth tables get their documented lifecycle.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { hashPassword } from "@/lib/auth/password";
import {
  purgeRateLimitWindows,
  purgeAIRequests,
  purgeReadNotifications,
  RETENTION_BATCH_SIZE,
} from "@/modules/retention/sweep";

const NOW = new Date("2026-12-15T05:30:00.000Z");
const DAY = 86_400_000;

let userId: string;

beforeAll(async () => {
  const email = `retention-${Date.now()}@focusos.local`;
  userId = (
    await db.user.create({
      data: {
        email,
        name: "Retention Probe",
        passwordHash: await hashPassword("Password123"),
      },
    })
  ).id;
});

describe("RateLimitWindow retention", () => {
  it("deletes stale buckets, keeps fresh ones", async () => {
    const stamp = Date.now(); // ONE stamp — the keys and the assertion must agree
    await db.rateLimitWindow.create({
      data: { key: `stale-${stamp}`, windowStart: 1, count: 3, updatedAt: new Date(NOW.getTime() - 30 * DAY) },
    });
    await db.rateLimitWindow.create({
      data: { key: `fresh-${stamp}`, windowStart: 1, count: 1, updatedAt: new Date(NOW.getTime() - 1 * DAY) },
    });
    const result = await purgeRateLimitWindows(new Date(NOW.getTime() - 7 * DAY));
    expect(result.deleted).toBe(1);
    const freshCount = await db.rateLimitWindow.count({ where: { key: { startsWith: `fresh-${stamp}` } } });
    expect(freshCount).toBe(1);
  });
});

describe("AIRequest retention", () => {
  it("deletes old telemetry, keeps recent rows", async () => {
    await db.aIRequest.create({
      data: { userId, role: "ANALYST", endpoint: "test", status: "OK", createdAt: new Date(NOW.getTime() - 120 * DAY) },
    });
    await db.aIRequest.create({
      data: { userId, role: "EXECUTOR", endpoint: "test", status: "OK", createdAt: new Date(NOW.getTime() - 10 * DAY) },
    });
    const result = await purgeAIRequests(new Date(NOW.getTime() - 90 * DAY));
    expect(result.deleted).toBe(1);
    const remaining = await db.aIRequest.count({ where: { userId } });
    expect(remaining).toBe(1);
  });
});

describe("Notification retention", () => {
  it("deletes only READ notifications past the cutoff — unread is NEVER auto-deleted", async () => {
    const old = new Date(NOW.getTime() - 120 * DAY);
    await db.notification.create({
      data: { userId, type: "SYSTEM", title: "read old", body: "", readAt: old, createdAt: old },
    });
    await db.notification.create({
      data: { userId, type: "SYSTEM", title: "UNread old — must survive", body: "", readAt: null, createdAt: old },
    });
    await db.notification.create({
      data: { userId, type: "SYSTEM", title: "read recent — must survive", body: "", readAt: new Date(NOW.getTime() - 5 * DAY) },
    });
    const result = await purgeReadNotifications(new Date(NOW.getTime() - 90 * DAY));
    expect(result.deleted).toBe(1);
    const titles = (await db.notification.findMany({ where: { userId } })).map((n) => n.title);
    expect(titles).toContain("UNread old — must survive");
    expect(titles).toContain("read recent — must survive");
    expect(titles).not.toContain("read old");
  });
});

describe("batching", () => {
  it("sweeps more rows than one batch by looping bounded deletes", async () => {
    const cutoff = new Date(NOW.getTime() - 7 * DAY);
    // Clean slate — earlier tests in this file legitimately left survivors.
    await db.aIRequest.deleteMany({ where: { userId } });
    // More AIRequest rows than RETENTION_BATCH_SIZE forces ≥2 batches.
    const total = RETENTION_BATCH_SIZE + 7;
    const rows = Array.from({ length: total }, (_, i) => ({
      userId,
      role: "ANALYST" as const,
      endpoint: `batch-${i}`,
      status: "OK" as const,
      createdAt: new Date(NOW.getTime() - 200 * DAY - i),
    }));
    await db.aIRequest.createMany({ data: rows });
    const result = await purgeAIRequests(cutoff);
    expect(result.batches).toBeGreaterThanOrEqual(2);
    expect(result.deleted).toBe(total);
    const remaining = await db.aIRequest.count({ where: { userId, endpoint: { startsWith: "batch-" } } });
    expect(remaining).toBe(0);
  });
});
