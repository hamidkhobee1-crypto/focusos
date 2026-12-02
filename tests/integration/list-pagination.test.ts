/**
 * Integration — Phase F real pagination on the main lists.
 *
 * The real GET route handlers are exercised with real signed sessions against
 * the local sqlite test DB (never Turso). Contract under test:
 *  - Absent page/pageSize keeps the exact Phase E behavior (hard cap +
 *    honest hasMore flag) — envelope gains no page fields.
 *  - With page/pageSize the envelope grows additive fields and pages traverse
 *    deterministically (tasks keep the priority-weighted sort across pages;
 *    finance summary stays computed over ALL matching rows, not the page).
 *  - Ownership: another user's rows never leak into any page.
 */
import { beforeAll, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { hashPassword } from "@/lib/auth/password";
import { signSession } from "@/lib/auth/session";
import { summarizeFinance } from "@/modules/finance/calc";

// The handlers read the session via next/headers cookies(); a fixed mock with
// a mutable token lets each call impersonate the intended test user.
const state = vi.hoisted(() => ({ token: "" }));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (name === "fos_session" ? { value: state.token } : undefined),
  }),
}));

import { GET as tasksGET } from "@/app/api/tasks/route";
import { GET as financeGET } from "@/app/api/finance/route";
import { GET as timeEntriesGET } from "@/app/api/time-entries/route";
import { GET as ideasGET } from "@/app/api/ideas/route";

let userA: { id: string; email: string };
let userB: { id: string; email: string };
let projectA: { id: string };
let taskForEntries: { id: string };

beforeAll(async () => {
  const makeUser = async (name: string) =>
    db.user.create({
      data: {
        email: `test-paging-${Date.now()}-${name}@focusos.local`,
        name: `Paging ${name}`,
        passwordHash: await hashPassword("Password123"),
        settings: { create: { timezone: "Asia/Tehran", dailyCapacityMinutes: 180 } },
      },
    });
  userA = await makeUser("A");
  userB = await makeUser("B");
  projectA = await db.project.create({
    data: { userId: userA.id, title: "پروژه صفحه‌بندی", status: "ACTIVE" },
  });
  const projectB = await db.project.create({
    data: { userId: userB.id, title: "پروژه کاربر دوم", status: "ACTIVE" },
  });

  // 7 tasks for A across all four priority weights (deterministic weighted
  // sort), 3 for B — B's rows must never appear in A's pages.
  const base = Date.now();
  const priorities = ["CRITICAL", "HIGH", "MEDIUM", "LOW"];
  await db.task.createMany({
    data: Array.from({ length: 7 }, (_, i) => ({
      userId: userA.id,
      projectId: projectA.id,
      title: `وظیفه ${i + 1}`,
      priority: priorities[i % priorities.length],
      dueDate: new Date(base + (i + 1) * 86_400_000),
    })),
  });
  await db.task.createMany({
    data: Array.from({ length: 3 }, (_, i) => ({
      userId: userB.id,
      projectId: projectB.id,
      title: `موضوع کاربر دوم ${i + 1}`,
      priority: "CRITICAL",
    })),
  });

  // One A-task feeds 7 time entries spaced hours apart (startedAt desc order).
  taskForEntries = await db.task.create({
    data: { userId: userA.id, projectId: projectA.id, title: "وظیفه ثبت زمان" },
  });
  await db.timeEntry.createMany({
    data: Array.from({ length: 7 }, (_, i) => ({
      userId: userA.id,
      taskId: taskForEntries.id,
      projectId: projectA.id,
      minutes: 25,
      startedAt: new Date(base - i * 3_600_000),
      source: "MANUAL",
    })),
  });

  // 7 finance transactions with distinct occurredAt; mixed kinds so the
  // six-way summary over ALL rows differs from any single page.
  await db.financialTransaction.createMany({
    data: Array.from({ length: 7 }, (_, i) => ({
      userId: userA.id,
      type: i % 2 === 0 ? "INCOME" : "EXPENSE",
      status: i % 2 === 0 ? "COMPLETED" : "PENDING",
      kind: i % 3 === 0 ? "POTENTIAL" : "ACTUAL",
      amount: 100_000 * (i + 1),
      category: "آزمون",
      occurredAt: new Date(base - i * 86_400_000),
    })),
  });

  // 7 ideas (BACKLOG, newest-first); two share a title word so the similarity
  // pool must still mark them even when they land on different pages.
  const titles = [
    "فروشگاه آنلاین صنایع دستی",
    "پلتفرم آموزش فروش آنلاین",
    "سرویس اشتراک کتاب",
    "ابزار برنامه‌ریزی روزانه",
    "مارکت‌پیس دوره‌های آنلاین",
    "کارگاه تولید محتوا",
    "دستیار فروش تلفنی",
  ];
  await db.idea.createMany({
    data: titles.map((title, i) => ({
      userId: userA.id,
      title,
      status: "BACKLOG",
      updatedAt: new Date(base - i * 60_000),
    })),
  });
});

async function asUser<T>(userId: string, fn: () => Promise<T>): Promise<T> {
  state.token = await signSession(userId, 0);
  return fn();
}

function req(path: string): NextRequest {
  return new NextRequest(`http://localhost${path}`);
}

async function data(resOrPromise: Response | Promise<Response>): Promise<Record<string, unknown>> {
  const res = await resOrPromise;
  const json = (await res.json()) as { ok: boolean; data: Record<string, unknown> };
  expect(json.ok).toBe(true);
  return json.data;
}

describe("GET /api/tasks — default mode stays exactly Phase E", () => {
  it("no page params: capped list + hasMore, envelope carries no page fields", async () => {
    const d = await asUser(userA.id, () => data(tasksGET(req("/api/tasks"))));
    expect(Array.isArray(d.tasks)).toBe(true);
    expect((d.tasks as unknown[]).length).toBe(8);
    expect(d.hasMore).toBe(false);
    expect("page" in d).toBe(false);
    expect("pageSize" in d).toBe(false);
    expect("total" in d).toBe(false);
  });
});

describe("GET /api/tasks — paged mode", () => {
  it("page 1 of pageSize 3 returns exactly 3 with honest hasMore + total", async () => {
    const d = await asUser(userA.id, () => data(tasksGET(req("/api/tasks?page=1&pageSize=3"))));
    expect(d.page).toBe(1);
    expect(d.pageSize).toBe(3);
    expect(d.total).toBe(8);
    expect((d.tasks as unknown[]).length).toBe(3);
    expect(d.hasMore).toBe(true);
  });

  it("walking all pages reproduces the full priority-weighted order", async () => {
    const WEIGHT: Record<string, number> = { CRITICAL: 0, HIGH: 1, MEDIUM: 2, LOW: 3 };
    const seen: string[] = [];
    const weights: number[] = [];
    for (let p = 1; p <= 5; p++) {
      const d = await asUser(userA.id, () =>
        data(tasksGET(req(`/api/tasks?page=${p}&pageSize=3`)))
      );
      for (const t of d.tasks as { title: string; priority: string }[]) {
        seen.push(t.title);
        weights.push(WEIGHT[t.priority] ?? 99);
      }
      if (d.hasMore === false) break;
    }
    expect(seen).toHaveLength(8);
    const sorted = [...weights].sort((a, b) => a - b);
    expect(weights).toEqual(sorted);
    expect(new Set(seen).size).toBe(8);
  });

  it("page beyond the end is empty and honestly reports hasMore=false", async () => {
    const d = await asUser(userA.id, () => data(tasksGET(req("/api/tasks?page=99&pageSize=3"))));
    expect(d.tasks).toEqual([]);
    expect(d.hasMore).toBe(false);
    expect(d.total).toBe(8);
  });

  it("another user's tasks never leak into any page", async () => {
    const d = await asUser(userA.id, () => data(tasksGET(req("/api/tasks?page=1&pageSize=50"))));
    const titles = (d.tasks as { title: string }[]).map((t) => t.title);
    expect(titles.every((t) => !t.includes("کاربر دوم"))).toBe(true);
    const d2 = await asUser(userB.id, () => data(tasksGET(req("/api/tasks?page=1&pageSize=50"))));
    expect(((d2.tasks as unknown[]) ?? []).length).toBe(3);
    expect((d2.total as number)).toBe(3);
  });
});

describe("GET /api/time-entries — paged mode", () => {
  it("pages traverse newest-first deterministically", async () => {
    const d1 = await asUser(userA.id, () =>
      data(timeEntriesGET(req("/api/time-entries?page=1&pageSize=3")))
    );
    const d2 = await asUser(userA.id, () =>
      data(timeEntriesGET(req("/api/time-entries?page=2&pageSize=3")))
    );
    expect(d1.entries).toHaveLength(3);
    expect(d1.hasMore).toBe(true);
    expect(d2.entries).toHaveLength(3);
    expect(d2.hasMore).toBe(true);
    const times = [...(d1.entries as { startedAt: string }[]), ...(d2.entries as { startedAt: string }[])].map(
      (e) => new Date(e.startedAt).getTime()
    );
    const descending = [...times].sort((a, b) => b - a);
    expect(times).toEqual(descending);
    const ids1 = new Set((d1.entries as { id: string }[]).map((e) => e.id));
    for (const e of d2.entries as { id: string }[]) expect(ids1.has(e.id)).toBe(false);
  });

  it("default mode keeps the Phase E envelope (no page fields)", async () => {
    const d = await asUser(userA.id, () => data(timeEntriesGET(req("/api/time-entries"))));
    expect((d.entries as unknown[]).length).toBe(7);
    expect("page" in d).toBe(false);
    expect(d.hasMore).toBe(false);
  });
});

describe("GET /api/finance — summary stays over ALL matching rows", () => {
  it("paged mode: pages + honest hasMore; summary identical on every page", async () => {
    const all = await asUser(userA.id, () => data(financeGET(req("/api/finance?page=1&pageSize=100"))));
    const expectedSummary = all.summary;
    const p1 = await asUser(userA.id, () => data(financeGET(req("/api/finance?page=1&pageSize=4"))));
    const p2 = await asUser(userA.id, () => data(financeGET(req("/api/finance?page=2&pageSize=4"))));
    expect(p1.transactions).toHaveLength(4);
    expect(p1.hasMore).toBe(true);
    expect(p1.page).toBe(1);
    expect(p2.transactions).toHaveLength(3);
    expect(p2.hasMore).toBe(false);
    expect(p2.summary).toEqual(expectedSummary);
    expect(p1.summary).toEqual(expectedSummary);
    const ids = new Set((p1.transactions as { id: string }[]).map((t) => t.id));
    for (const t of p2.transactions as { id: string }[]) expect(ids.has(t.id)).toBe(false);
  });

  it("the six-way summary equals the calculator over all seeded rows", async () => {
    const rows = await db.financialTransaction.findMany({
      where: { userId: userA.id },
      select: { type: true, status: true, kind: true, amount: true },
    });
    const expected = summarizeFinance(
      rows.map((t) => ({
        type: t.type as "INCOME" | "EXPENSE",
        status: t.status as "PENDING" | "COMPLETED",
        kind: t.kind as "ACTUAL" | "ESTIMATED" | "POTENTIAL",
        amount: t.amount,
      }))
    );
    const d = await asUser(userA.id, () => data(financeGET(req("/api/finance?page=1&pageSize=4"))));
    expect(d.summary).toEqual(expected);
  });

  it("default mode keeps the Phase E envelope (no page fields)", async () => {
    const d = await asUser(userA.id, () => data(financeGET(req("/api/finance"))));
    expect("page" in d).toBe(false);
    expect("summary" in d).toBe(true);
  });
});

describe("GET /api/ideas — paged mode keeps bucket semantics", () => {
  it("paged list carries the intelligence layer and honest hasMore", async () => {
    const d = await asUser(userA.id, () => data(ideasGET(req("/api/ideas?page=1&pageSize=3"))));
    expect(d.page).toBe(1);
    expect(d.pageSize).toBe(3);
    expect((d.ideas as unknown[]).length).toBe(3);
    expect(d.hasMore).toBe(true);
    for (const idea of d.ideas as { intelligence: { bucket: string; reason: string } }[]) {
      expect(typeof idea.intelligence.bucket).toBe("string");
      expect(idea.intelligence.reason.length).toBeGreaterThan(0);
    }
  });

  it("page 2 exists and never repeats page 1 rows", async () => {
    const p1 = await asUser(userA.id, () => data(ideasGET(req("/api/ideas?page=1&pageSize=3"))));
    const p2 = await asUser(userA.id, () => data(ideasGET(req("/api/ideas?page=2&pageSize=3"))));
    const ids = new Set((p1.ideas as { id: string }[]).map((i) => i.id));
    expect((p2.ideas as unknown[]).length).toBe(3);
    for (const i of p2.ideas as { id: string }[]) expect(ids.has(i.id)).toBe(false);
  });

  it("q filter works in paged mode (SQL contains)", async () => {
    const d = await asUser(userA.id, () =>
      data(ideasGET(req(`/api/ideas?page=1&pageSize=50&q=${encodeURIComponent("فروش")}`)))
    );
    const titles = (d.ideas as { title: string }[]).map((i) => i.title);
    expect(titles.length).toBeGreaterThanOrEqual(2);
    expect(titles.every((t) => t.includes("فروش"))).toBe(true);
  });

  it("default mode keeps the Phase E envelope (no page fields)", async () => {
    const d = await asUser(userA.id, () => data(ideasGET(req("/api/ideas"))));
    expect((d.ideas as unknown[]).length).toBe(7);
    expect("page" in d).toBe(false);
  });
});
