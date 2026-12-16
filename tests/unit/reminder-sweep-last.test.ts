/**
 * Unit — wave #78: the read side of the scheduled reminder sweep
 * («آخرین یادآور زمان‌بندی‌شده»). Wave #76's sweep writes ONE system audit
 * row per run (userId null) and the general audit reader is strictly
 * user-scoped — that summary was invisible to the product. This suite pins
 * the shaped, privacy-safe reader: deterministic shaping (pure
 * shapeLastSweep), newest-first selection over SYSTEM rows only (a
 * future-dated USER-scoped decoy must never win), the honest
 * available/readable contract (never invented numbers), staleness past the
 * 2h heartbeat, and the hard privacy boundary — the requesting user sees
 * only THEIR OWN failure text; every other failure is a bare count with no
 * identity. Plus the UI pin that the agent page really renders the card.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { db } from "@/lib/db";
import { hashPassword } from "@/lib/auth/password";
import {
  SWEEP_AUDIT_ACTION,
  SWEEP_STALE_MINUTES,
  loadLastReminderSweep,
  shapeLastSweep,
} from "@/modules/notifications/sweep-last";

const ROOT = resolve(__dirname, "../..");

const NOW = new Date("2026-12-16T12:00:00.000Z");

function systemRowMeta(overrides: Record<string, unknown> = {}): string {
  return JSON.stringify({
    sweptAt: NOW.toISOString(),
    candidates: 5,
    synced: 4,
    remindersCreated: 3,
    quietHoursSkipped: 1,
    truncated: false,
    failures: [],
    ...overrides,
  });
}

describe("shapeLastSweep — pure, deterministic shaping", () => {
  it("no row → honest «available: false» (nothing invented)", () => {
    const view = shapeLastSweep(null, "u-me", NOW);
    expect(view.available).toBe(false);
    expect(view.readable).toBe(false);
    expect(view.sweptAt).toBeNull();
    expect(view.candidates).toBeNull();
    expect(view.myFailures).toEqual([]);
    expect(view.stale).toBe(false);
  });

  it("a real system row shapes every count and its own age", () => {
    const row = {
      createdAt: new Date(NOW.getTime() + 4 * 60_000),
      meta: systemRowMeta(),
    };
    const view = shapeLastSweep(row, "u-me", NOW);
    expect(view.available).toBe(true);
    expect(view.readable).toBe(true);
    expect(view.sweptAt).toBe(NOW.toISOString());
    expect(view.ageMinutes).toBe(0);
    expect(view.stale).toBe(false);
    expect(view.candidates).toBe(5);
    expect(view.synced).toBe(4);
    expect(view.remindersCreated).toBe(3);
    expect(view.quietHoursSkipped).toBe(1);
    expect(view.truncated).toBe(false);
    expect(view.myFailures).toEqual([]);
    expect(view.otherFailuresCount).toBeNull(); // no failures at all → no count line
    expect(view.totalFailures).toBeNull();
  });

  it("the privacy boundary: own failures verbatim, others a bare count — no identity crosses", () => {
    const row = {
      createdAt: NOW,
      meta: JSON.stringify({
        sweptAt: NOW.toISOString(),
        candidates: 2,
        synced: 1,
        remindersCreated: 1,
        quietHoursSkipped: 0,
        truncated: false,
        failures: [
          { userId: "u-me", error: "boom-mine-verbatim" },
          { userId: "u-other-78", error: "boom-other-secret" },
          { userId: "u-third", error: "boom-third-secret" },
        ],
      }),
    };
    const view = shapeLastSweep(row, "u-me", NOW);
    expect(view.myFailures).toEqual(["boom-mine-verbatim"]);
    expect(view.otherFailuresCount).toBe(2);
    expect(view.totalFailures).toBe(3);
    // The whole view, serialized, carries no other user's id or error text.
    const serialized = JSON.stringify(view);
    expect(serialized).not.toContain("u-other-78");
    expect(serialized).not.toContain("u-third");
    expect(serialized).not.toContain("boom-other-secret");
    expect(serialized).not.toContain("boom-third-secret");
  });

  it("staleness is flagged honestly past the 2h heartbeat + slack", () => {
    const staleAt = new Date(NOW.getTime() - (SWEEP_STALE_MINUTES + 1) * 60_000);
    const view = shapeLastSweep(
      { createdAt: staleAt, meta: systemRowMeta({ sweptAt: staleAt.toISOString() }) },
      "u-me",
      NOW
    );
    expect(view.stale).toBe(true);
    expect(view.ageMinutes).toBe(SWEEP_STALE_MINUTES + 1);
    const fresh = shapeLastSweep(
      { createdAt: NOW, meta: systemRowMeta() },
      "u-me",
      NOW
    );
    expect(fresh.stale).toBe(false);
  });

  it("an unreadable meta is honest (readable: false) — numbers are never invented", () => {
    const broken = shapeLastSweep({ createdAt: NOW, meta: "not-json{{" }, "u-me", NOW);
    expect(broken.available).toBe(true);
    expect(broken.readable).toBe(false);
    expect(broken.candidates).toBeNull();
    const array = shapeLastSweep({ createdAt: NOW, meta: "[1,2,3]" }, "u-me", NOW);
    expect(array.readable).toBe(false);
  });

  it("corrupted numeric fields degrade to null, never to a fabricated number", () => {
    const view = shapeLastSweep(
      {
        createdAt: NOW,
        meta: JSON.stringify({
          sweptAt: NOW.toISOString(),
          candidates: "many",
          remindersCreated: NaN,
          truncated: "yes",
          failures: [{ noUserId: true }],
        }),
      },
      "u-me",
      NOW
    );
    expect(view.candidates).toBeNull();
    expect(view.remindersCreated).toBeNull();
    expect(view.truncated).toBeNull();
    expect(view.totalFailures).toBeNull();
    expect(view.myFailures).toEqual([]);
    expect(view.otherFailuresCount).toBeNull();
  });
});

describe("loadLastReminderSweep — real per-worker DB read", () => {
  let userId: string;
  const auditIds: string[] = [];

  beforeAll(async () => {
    const user = await db.user.create({
      data: {
        email: `sweep-last-${Date.now()}@focusos.local`,
        name: "Sweep Last Test",
        passwordHash: await hashPassword("Password123"),
        settings: { create: {} },
      },
    });
    userId = user.id;
    // Other suites (reminder-sweep's real-DB e2e) write REAL sweep rows
    // concurrently on the same per-worker DB. Our rows are future-dated an
    // hour ahead so the newest-first read stays deterministic regardless.
    const base = Date.now();

    // C — a USER-scoped decoy, NEWER than everything (2h ahead): the query
    // filters userId null, so it must never surface, however fresh it is.
    const decoy = await db.auditLog.create({
      data: {
        userId,
        action: SWEEP_AUDIT_ACTION,
        meta: JSON.stringify({ candidates: -7, decoy: true }),
        createdAt: new Date(base + 7_200_000),
      },
    });
    // B — an older SYSTEM row.
    const older = await db.auditLog.create({
      data: {
        userId: null,
        action: SWEEP_AUDIT_ACTION,
        meta: systemRowMeta({ candidates: 1, remindersCreated: 0 }),
        createdAt: new Date(base),
      },
    });
    // A — the NEWEST system row, one hour ahead of every real row any
    // parallel suite can write in this window.
    const newest = await db.auditLog.create({
      data: {
        userId: null,
        action: SWEEP_AUDIT_ACTION,
        meta: JSON.stringify({
          sweptAt: NOW.toISOString(),
          candidates: 7,
          synced: 6,
          remindersCreated: 2,
          quietHoursSkipped: 1,
          truncated: false,
          failures: [
            { userId, error: "boom-mine-verbatim" },
            { userId: "u-other-78", error: "boom-other-secret" },
          ],
        }),
        createdAt: new Date(base + 3_600_000),
      },
    });
    auditIds.push(decoy.id, older.id, newest.id);
  });

  afterAll(async () => {
    await db.auditLog.deleteMany({ where: { id: { in: auditIds } } });
    await db.user.deleteMany({ where: { id: userId } });
  });

  it("returns the newest SYSTEM row only — user-scoped decoy never wins", async () => {
    const view = await loadLastReminderSweep(userId, NOW);
    expect(view.available).toBe(true);
    expect(view.readable).toBe(true);
    expect(view.candidates).toBe(7);
    expect(view.remindersCreated).toBe(2);
    expect(view.synced).toBe(6);
    expect(view.quietHoursSkipped).toBe(1);
    expect(view.sweptAt).toBe(NOW.toISOString());
    expect(view.ageMinutes).toBe(0);
    expect(view.stale).toBe(false);
  });

  it("own failure detail passes; other users' failures stay a bare count", async () => {
    const view = await loadLastReminderSweep(userId, NOW);
    expect(view.myFailures).toEqual(["boom-mine-verbatim"]);
    expect(view.otherFailuresCount).toBe(1);
    expect(view.totalFailures).toBe(2);
    const serialized = JSON.stringify(view);
    expect(serialized).not.toContain("u-other-78");
    expect(serialized).not.toContain("boom-other-secret");
    // The decoy's marker can never appear either.
    expect(serialized).not.toContain('"decoy":true');
    expect(view.candidates).toBe(7); // not -7
  });
});

describe("the agent page renders the «آخرین یادآور زمان‌بندی‌شده» card (source pins)", () => {
  const read = (rel: string): string => readFileSync(resolve(ROOT, rel), "utf8");

  it("the card exists with its fetch path and honest boundary line", () => {
    const src = read("src/app/(dashboard)/agent/page.tsx");
    expect(src).toContain("آخرین یادآور زمان‌بندی‌شده");
    expect(src).toContain("/api/notifications/sweep/last");
    expect(src).toContain("ReminderSweepLastView");
    expect(src).toContain("جزئیات محرمانه");
  });

  it("the route is authenticated, read-only and rate-limited (source pin)", () => {
    const src = read("src/app/api/notifications/sweep/last/route.ts");
    expect(src).toContain("auth: true");
    expect(src).toContain("loadLastReminderSweep");
    expect(src).toContain("notifications:sweep-last");
    expect(src).not.toContain("method: \"POST\"");
  });

  it("the reader is scoped to the system action and userId null (source pin)", () => {
    const src = read("src/modules/notifications/sweep-last.ts");
    expect(src).toContain('action: SWEEP_AUDIT_ACTION, userId: null');
    expect(src).toContain("orderBy: { createdAt: \"desc\" }");
  });
});
