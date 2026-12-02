/**
 * Integration — Phase E audit trail reader: strictly owner-scoped, honest
 * pagination (page size + hasMore probe), action prefix filter, and safe
 * meta parsing. Rows are seeded with distinct createdAt values so ordering
 * is deterministic.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { hashPassword } from "@/lib/auth/password";
import { listAuditEvents } from "@/lib/audit";

let userA: { id: string; email: string };
let userB: { id: string; email: string };

beforeAll(async () => {
  const make = async (name: string) =>
    db.user.create({
      data: {
        email: `test-audit-${Date.now()}-${name}@focusos.local`,
        name: `Audit ${name}`,
        passwordHash: await hashPassword("Password123"),
        settings: { create: { timezone: "Asia/Tehran", dailyCapacityMinutes: 180 } },
      },
    });
  userA = await make("A");
  userB = await make("B");

  // 25 events for A (two pages of 20), 2 for B, spaced minutes apart.
  const base = Date.now();
  const rows = Array.from({ length: 25 }, (_, i) => ({
    userId: userA.id,
    action: i < 22 ? `idea.created` : `auth.login`,
    entity: "Idea",
    entityId: `idea-${i}`,
    meta: JSON.stringify({ index: i }),
    ip: null as string | null,
    createdAt: new Date(base - (25 - i) * 60_000),
  }));
  rows.push(
    { userId: userB.id, action: "auth.login", entity: "User", entityId: userB.id, meta: "{}", ip: null, createdAt: new Date(base - 1000) },
    { userId: userB.id, action: "idea.created", entity: "Idea", entityId: "other", meta: "{}", ip: null, createdAt: new Date(base - 2000) }
  );
  await db.auditLog.createMany({ data: rows });
});

describe("listAuditEvents — ownership, paging, filter", () => {
  it("page 1 holds exactly pageSize items and reports hasMore honestly", async () => {
    const page1 = await listAuditEvents(userA.id, { page: 1, pageSize: 20 });
    expect(page1.events).toHaveLength(20);
    expect(page1.hasMore).toBe(true);
    expect(page1.page).toBe(1);
  });

  it("Phase H: total counts ALL matching rows, not the page, and follows the filter", async () => {
    const page1 = await listAuditEvents(userA.id, { page: 1, pageSize: 20 });
    expect(page1.total).toBe(25);
    const page2 = await listAuditEvents(userA.id, { page: 2, pageSize: 20 });
    expect(page2.total).toBe(25); // total is over the whole matched set
    const ideas = await listAuditEvents(userA.id, { pageSize: 5, action: "idea." });
    expect(ideas.total).toBe(22);
    expect(ideas.events).toHaveLength(5);
    const auth = await listAuditEvents(userA.id, { pageSize: 100, action: "auth." });
    expect(auth.total).toBe(3);
    const b = await listAuditEvents(userB.id, { pageSize: 20 });
    expect(b.total).toBe(2); // ownership holds for the count too
  });

  it("page 2 holds the remainder and hasMore flips to false", async () => {
    const page2 = await listAuditEvents(userA.id, { page: 2, pageSize: 20 });
    expect(page2.events).toHaveLength(5);
    expect(page2.hasMore).toBe(false);
  });

  it("events beyond the last page are empty, not fabricated", async () => {
    const page9 = await listAuditEvents(userA.id, { page: 9, pageSize: 20 });
    expect(page9.events).toEqual([]);
    expect(page9.hasMore).toBe(false);
  });

  it("user B never sees user A's events (strict ownership)", async () => {
    const mine = await listAuditEvents(userB.id, { pageSize: 100 });
    expect(mine.events).toHaveLength(2);
    const entityIds = mine.events.map((e) => e.entityId).sort();
    expect(entityIds).toEqual(["other", userB.id].sort());
    const idsB = new Set(mine.events.map((e) => e.id));
    const page1A = await listAuditEvents(userA.id, { pageSize: 20 });
    expect(page1A.events.every((e) => !idsB.has(e.id))).toBe(true);
  });

  it("action prefix filter returns only matching actions", async () => {
    const auth = await listAuditEvents(userA.id, { pageSize: 100, action: "auth." });
    expect(auth.events.length).toBeGreaterThan(0);
    expect(auth.events.every((e) => e.action.startsWith("auth."))).toBe(true);
    expect(auth.events.every((e) => e.action !== "idea.created")).toBe(true);
  });

  it("newest first ordering and parsed meta", async () => {
    const page = await listAuditEvents(userA.id, { page: 1, pageSize: 20 });
    const times = page.events.map((e) => e.createdAt);
    const descending = [...times].sort((a, b) => (a < b ? 1 : -1));
    expect(times).toEqual(descending);
    expect(page.events[0].meta).toEqual({ index: 24 });
    expect(page.events[0].entityId).toBe("idea-24");
  });
});
