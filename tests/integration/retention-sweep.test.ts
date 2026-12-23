/**
 * Integration — hardening wave: the data-retention sweep on a real DB.
 * The policy is explicit and the test pins BOTH directions: what MUST be
 * deleted (stale rate-limit windows, old AI telemetry, old READ
 * notifications) and what MUST SURVIVE (audit logs — never pruned without an
 * explicit policy —, unread notifications, fresh rows of every kind).
 */
import { beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { hashPassword } from "@/lib/auth/password";
import { runRetentionSweep, retentionSecretConfigured, retentionSecretMatches } from "@/modules/retention/sweep";

let user: { id: string };
const NOW = new Date("2026-12-23T10:00:00.000Z");
const OLD = new Date(NOW.getTime() - 200 * 86_400_000); // 200 days old
const RECENT = new Date(NOW.getTime() - 2 * 86_400_000); // 2 days old

beforeAll(async () => {
  const email = `retention-${Date.now()}-${Math.floor(Math.random() * 1e6)}@focusos.local`;
  user = await db.user.create({
    data: { email, name: "Retention", passwordHash: await hashPassword("Password123") },
  });
});

describe("retention sweep — the first retention policy", () => {
  it("deletes stale rows and keeps live/user-owned ones (real counts)", async () => {
    // Seed: OLD + RECENT rate-limit windows; OLD + RECENT AI requests;
    // OLD-read, OLD-unread, RECENT-read notifications; an OLD audit row.
    await db.rateLimitWindow.create({
      data: { key: `probe:old:${user.id}`, windowStart: Math.floor(OLD.getTime() / 1000), count: 5 },
    });
    await db.rateLimitWindow.create({
      data: { key: `probe:recent:${user.id}`, windowStart: Math.floor(RECENT.getTime() / 1000), count: 2 },
    });
    await db.aIRequest.create({
      data: { userId: user.id, role: "EXECUTOR", endpoint: "/api/ai/insight", status: "OK", createdAt: OLD },
    });
    await db.aIRequest.create({
      data: { userId: user.id, role: "EXECUTOR", endpoint: "/api/ai/insight", status: "OK", createdAt: RECENT },
    });
    await db.notification.create({
      data: { userId: user.id, type: "SYSTEM", title: "قدیمی خوانده‌شده", readAt: OLD, createdAt: OLD },
    });
    await db.notification.create({
      data: { userId: user.id, type: "SYSTEM", title: "قدیمی خوانده‌نشده", readAt: null, createdAt: OLD },
    });
    await db.notification.create({
      data: { userId: user.id, type: "SYSTEM", title: "تازه خوانده‌شده", readAt: RECENT, createdAt: RECENT },
    });
    await db.auditLog.create({
      data: { userId: user.id, action: "probe.old", entity: "Probe", createdAt: OLD },
    });

    const summary = await runRetentionSweep({ now: NOW });

    expect(summary.rateLimitWindowsDeleted).toBeGreaterThanOrEqual(1);
    expect(summary.aiRequestsDeleted).toBeGreaterThanOrEqual(1);
    expect(summary.readNotificationsDeleted).toBeGreaterThanOrEqual(1);
    expect(summary.auditLogDeleted).toBe(0);
    // The policy is honest in the summary itself:
    expect(summary.policies.auditLog).toContain("NEVER");

    // MUST survive:
    expect(await db.rateLimitWindow.findUnique({ where: { key: `probe:recent:${user.id}` } })).not.toBeNull();
    expect(
      await db.aIRequest.count({ where: { userId: user.id, createdAt: { gte: RECENT } } })
    ).toBe(1);
    expect(
      // the unread OLD notification survives — unread is pending attention
      await db.notification.count({ where: { userId: user.id, readAt: null } })
    ).toBe(1);
    expect(
      await db.notification.count({ where: { userId: user.id, title: "تازه خوانده‌شده" } })
    ).toBe(1);
    expect(await db.auditLog.count({ where: { userId: user.id, action: "probe.old" } })).toBe(1);

    // One audited system row records the run.
    const audit = await db.auditLog.findFirstOrThrow({
      where: { action: "retention.sweep" },
      orderBy: { createdAt: "desc" },
    });
    expect(audit.userId).toBeNull();
    const meta = JSON.parse(audit.meta) as { policies: { rateLimitDays: number } };
    expect(meta.policies.rateLimitDays).toBe(7); // the documented default
  });

  it("is idempotent: a second run deletes nothing new and stays honest", async () => {
    const summary = await runRetentionSweep({ now: NOW });
    expect(summary.rateLimitWindowsDeleted).toBe(0);
    expect(summary.aiRequestsDeleted).toBe(0);
    expect(summary.readNotificationsDeleted).toBe(0);
  });

  it("the secret gate mirrors the sweep contract (strength + constant-time compare)", () => {
    const strong = "r".repeat(16);
    expect(retentionSecretConfigured(undefined)).toBe(false);
    expect(retentionSecretConfigured("short")).toBe(false);
    expect(retentionSecretConfigured(strong)).toBe(true);
    expect(retentionSecretMatches(strong, strong)).toBe(true);
    expect(retentionSecretMatches(strong, null)).toBe(false);
    expect(retentionSecretMatches(strong, `x${strong.slice(1)}`)).toBe(false);
  });
});
