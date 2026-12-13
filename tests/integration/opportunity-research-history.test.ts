/**
 * Integration — wave #58: the research-run history ledger.
 *
 * The real route handlers run against the local sqlite test DB with a real
 * signed session and a mocked search provider. Contracts under test:
 *  - POST /api/opportunities/radar/research persists a SUCCESSFUL run (the
 *    exact outbound queries + the honest stats + the real sanitized hits
 *    with their freshness labels) and returns an additive researchRunId.
 *  - Unconfigured and error outcomes stay transient — zero rows, ever.
 *  - GET /api/opportunities/radar/research (history) is newest-first,
 *    bounded to 30, optionally narrowed per idea, parses every JSON column
 *    defensively (corrupt → empty/null, never fabricated) and never leaks
 *    another user's runs.
 *  - Deleting the idea keeps the run readable (SetNull + ideaTitle snapshot).
 */
import { beforeAll, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { signSession } from "@/lib/auth/session";

const state = vi.hoisted(() => ({ token: "" }));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (name === "fos_session" ? { value: state.token } : undefined),
  }),
}));

import { POST as researchPOST, GET as researchHistoryGET } from "@/app/api/opportunities/radar/research/route";

let userA: { id: string };
let userB: { id: string };
let userC: { id: string };
let ideaA: { id: string };
let ideaB1: { id: string };
let ideaB2: { id: string };

beforeAll(async () => {
  const makeUser = async (name: string) =>
    db.user.create({
      data: {
        email: `test-research-history-${Date.now()}-${name}@focusos.local`,
        name: `Research History ${name}`,
        passwordHash: "x",
        settings: { create: { timezone: "Asia/Tehran", dailyCapacityMinutes: 180 } },
      },
    });
  userA = await makeUser("A");
  userB = await makeUser("B");
  userC = await makeUser("C");

  const makeIdea = async (userId: string, title: string) =>
    db.idea.create({
      data: {
        userId,
        title,
        description: "یک ایدهٔ واقعی برای پژوهش بازار",
        category: "SaaS",
        tags: JSON.stringify(["ai"]),
      },
    });
  ideaA = await makeIdea(userA.id, "ایدهٔ پژوهش کاربر اول");
  ideaB1 = await makeIdea(userB.id, "ایدهٔ اول کاربر دوم");
  ideaB2 = await makeIdea(userB.id, "ایدهٔ دوم کاربر دوم");
});

function post(body: unknown): NextRequest {
  return new NextRequest("http://localhost/api/opportunities/radar/research", {
    method: "POST",
    body: JSON.stringify(body),
    headers: { "content-type": "application/json" },
  });
}

function historyGet(ideaId?: string): NextRequest {
  const url = ideaId
    ? `http://localhost/api/opportunities/radar/research?ideaId=${encodeURIComponent(ideaId)}`
    : "http://localhost/api/opportunities/radar/research";
  return new NextRequest(url, { method: "GET" });
}

// A realistic provider payload: eight distinct real-shaped results, each with
// a provider age signal (the same fixture DNA as the wave-#52 research test).
function stubConfiguredProvider(): void {
  vi.stubEnv("SEARCH_API_BASE", "https://api.example.test");
  vi.stubEnv("SEARCH_API_KEY", "test-key-58");
  const seen = new Map<string, number>();
  const fetchMock = vi.fn(async (input: string | URL | Request) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const q = decodeURIComponent(new URL(url).searchParams.get("q") ?? "");
    if (!seen.has(q)) seen.set(q, seen.size);
    const idx = Math.min(7, seen.get(q) ?? 0);
    return new Response(
      JSON.stringify({
        web: {
          results: [
            {
              title: `نتیجهٔ واقعی ${idx}`,
              url: `https://example.com/${idx}`,
              description: "گزارش واقعی بازار",
              age: "2 months ago",
            },
          ],
        },
      }),
      { status: 200, headers: { "content-type": "application/json" } }
    );
  });
  globalThis.fetch = fetchMock as typeof fetch;
}

describe("POST research — persistence of successful runs only (wave #58)", () => {
  it("persists a successful run and returns an additive researchRunId", async () => {
    stubConfiguredProvider();
    try {
      state.token = await signSession(userA.id, 0);
      const res = await researchPOST(post({ ideaId: ideaA.id }));
      const json = (await res.json()) as {
        ok: boolean;
        data: { status: string; researchRunId: string | null; hits: unknown[]; stats: unknown };
      };
      expect(json.ok).toBe(true);
      expect(json.data.status).toBe("ok");
      expect(json.data.researchRunId).toBeTruthy();

      const row = await db.researchRun.findUnique({ where: { id: json.data.researchRunId! } });
      expect(row).toBeTruthy();
      expect(row?.ideaId).toBe(ideaA.id);
      expect(row?.ideaTitle).toBe("ایدهٔ پژوهش کاربر اول");
      const queries = JSON.parse(row!.queries) as Array<{ intent: string; query: string }>;
      const stats = JSON.parse(row!.stats) as { queriesRun: number; hitsAfterDedupe: number };
      const hits = JSON.parse(row!.hits) as Array<{ freshness: string; dateBasis?: string; url: string }>;
      // The exact outbound questions, the honest stats math and the real
      // hits with their freshness basis survive the persistence roundtrip.
      expect(queries.length).toBe(8);
      expect(stats.queriesRun).toBe(8);
      expect(stats.hitsAfterDedupe).toBe(8);
      expect(hits.length).toBe(8);
      expect(hits.every((h) => h.freshness === "FRESH")).toBe(true);
      expect(hits.every((h) => h.dateBasis === "provider_age")).toBe(true);
    } finally {
      globalThis.fetch = fetch;
      vi.unstubAllEnvs();
    }
  });

  it("persists NOTHING on the honest unconfigured outcome", async () => {
    delete process.env.SEARCH_API_BASE;
    delete process.env.SEARCH_API_KEY;
    state.token = await signSession(userA.id, 0);
    const before = await db.researchRun.count({ where: { userId: userA.id } });
    const res = await researchPOST(post({ ideaId: ideaA.id }));
    const json = (await res.json()) as { ok: boolean; data: { status: string } };
    expect(json.ok).toBe(true);
    expect(json.data.status).toBe("unconfigured");
    const after = await db.researchRun.count({ where: { userId: userA.id } });
    expect(after).toBe(before); // a transient state is never a history row
  });

  it("persists NOTHING on a provider failure outcome", async () => {
    vi.stubEnv("SEARCH_API_BASE", "https://api.example.test");
    vi.stubEnv("SEARCH_API_KEY", "test-key-58");
    globalThis.fetch = vi.fn(async () => new Response("boom", { status: 500 })) as typeof fetch;
    try {
      state.token = await signSession(userA.id, 0);
      const before = await db.researchRun.count({ where: { userId: userA.id } });
      const res = await researchPOST(post({ ideaId: ideaA.id }));
      const json = (await res.json()) as { ok: boolean; data: { status: string } };
      expect(json.ok).toBe(true);
      expect(json.data.status).toBe("error");
      const after = await db.researchRun.count({ where: { userId: userA.id } });
      expect(after).toBe(before); // a failed probe is not research history
    } finally {
      globalThis.fetch = fetch;
      vi.unstubAllEnvs();
    }
  });
});

describe("GET research history — cap, order, defensive parsing, isolation (wave #58)", () => {
  it("is newest-first and bounded to 30", async () => {
    const base = Date.now();
    for (let i = 0; i < 31; i += 1) {
      await db.researchRun.create({
        data: {
          userId: userB.id,
          ideaId: i % 2 === 0 ? ideaB1.id : ideaB2.id,
          ideaTitle: i % 2 === 0 ? "ایدهٔ اول کاربر دوم" : "ایدهٔ دوم کاربر دوم",
          queries: JSON.stringify([{ intent: "competitors", query: `پرسش شمارهٔ ${i}` }]),
          stats: JSON.stringify({
            queriesRun: 8,
            queriesFailed: 0,
            rawHits: i,
            hitsAfterDedupe: i,
            duplicatesDropped: 0,
            byIntent: { competitors: i, pricing: 0, market_size: 0, channels: 0 },
            byFreshness: { FRESH: i, AGING: 0, STALE: 0, UNKNOWN: 0 },
          }),
          hits: JSON.stringify([
            {
              title: `نتیجهٔ ${i}`,
              url: `https://example.com/run-${i}`,
              snippet: "",
              domain: "example.com",
              intent: "competitors",
              freshness: "FRESH",
              dateBasis: "provider_age",
            },
          ]),
          createdAt: new Date(base - i * 60_000),
        },
      });
    }
    state.token = await signSession(userB.id, 0);
    const res = await researchHistoryGET(historyGet());
    const json = (await res.json()) as {
      ok: boolean;
      data: { history: Array<{ id: string; stats: { rawHits: number } | null }> };
    };
    expect(json.ok).toBe(true);
    const history = json.data.history;
    expect(history.length).toBe(30); // hard cap, never more
    // Newest first: the first row carries the largest stored counter.
    expect(history[0].stats?.rawHits).toBe(0);
    expect(history[29].stats?.rawHits).toBe(29);
  });

  it("parses corrupt rows defensively — empty/null, never fabricated", async () => {
    await db.researchRun.create({
      data: {
        userId: userB.id,
        ideaId: ideaB1.id,
        ideaTitle: "ران خراب",
        queries: "not-json-at-all",
        stats: "{broken",
        hits: "[truncated",
        createdAt: new Date(Date.now() - 5 * 60_000),
      },
    });
    state.token = await signSession(userB.id, 0);
    const res = await researchHistoryGET(historyGet());
    const json = (await res.json()) as {
      ok: boolean;
      data: { history: Array<{ ideaTitle: string; queries: unknown[]; stats: unknown; hits: unknown[] }> };
    };
    const corrupt = json.data.history.find((h) => h.ideaTitle === "ران خراب");
    expect(corrupt).toBeDefined();
    expect(Array.isArray(corrupt!.queries)).toBe(true);
    expect(corrupt!.queries.length).toBe(0);
    expect(corrupt!.stats).toBeNull();
    expect(Array.isArray(corrupt!.hits)).toBe(true);
    expect(corrupt!.hits.length).toBe(0);
  });

  it("narrows the ledger to one idea with the optional ideaId filter", async () => {
    state.token = await signSession(userB.id, 0);
    const res = await researchHistoryGET(historyGet(ideaB1.id));
    const json = (await res.json()) as {
      ok: boolean;
      data: { history: Array<{ ideaId: string | null }> };
    };
    expect(json.ok).toBe(true);
    expect(json.data.history.length).toBeGreaterThan(0);
    expect(json.data.history.every((h) => h.ideaId === ideaB1.id)).toBe(true);
  });

  it("never leaks another user's runs", async () => {
    state.token = await signSession(userC.id, 0);
    const res = await researchHistoryGET(historyGet());
    const json = (await res.json()) as {
      ok: boolean;
      data: { history: Array<{ ideaTitle: string }> };
    };
    expect(json.data.history.some((h) => h.ideaTitle.includes("کاربر دوم"))).toBe(false);
  });

  it("keeps the run readable after idea deletion (SetNull + snapshot)", async () => {
    const doomed = await db.idea.create({
      data: {
        userId: userB.id,
        title: "ایده‌ای که حذف می‌شود",
        description: "",
        category: "SaaS",
        tags: JSON.stringify([]),
      },
    });
    const run = await db.researchRun.create({
      data: {
        userId: userB.id,
        ideaId: doomed.id,
        ideaTitle: "ایده‌ای که حذف می‌شود",
        queries: JSON.stringify([{ intent: "channels", query: "کانال فروش" }]),
        stats: JSON.stringify({
          queriesRun: 8,
          queriesFailed: 0,
          rawHits: 1,
          hitsAfterDedupe: 1,
          duplicatesDropped: 0,
          byIntent: { competitors: 0, pricing: 0, market_size: 0, channels: 1 },
          byFreshness: { FRESH: 1, AGING: 0, STALE: 0, UNKNOWN: 0 },
        }),
        hits: JSON.stringify([
          {
            title: "نتیجهٔ بازمانده",
            url: "https://example.com/survivor",
            snippet: "",
            domain: "example.com",
            intent: "channels",
            freshness: "FRESH",
            dateBasis: "provider_age",
          },
        ]),
      },
    });
    await db.idea.delete({ where: { id: doomed.id } });
    const row = await db.researchRun.findUnique({ where: { id: run.id } });
    expect(row).toBeTruthy();
    expect(row?.ideaId).toBeNull();
    expect(row?.ideaTitle).toBe("ایده‌ای که حذف می‌شود");

    state.token = await signSession(userB.id, 0);
    const res = await researchHistoryGET(historyGet());
    const json = (await res.json()) as {
      ok: boolean;
      data: { history: Array<{ id: string; ideaId: string | null; ideaTitle: string; hits: Array<{ url: string }> }> };
    };
    const survivor = json.data.history.find((h) => h.id === run.id);
    expect(survivor).toBeDefined();
    expect(survivor!.ideaId).toBeNull();
    expect(survivor!.ideaTitle).toBe("ایده‌ای که حذف می‌شود");
    expect(survivor!.hits[0]?.url).toBe("https://example.com/survivor");
  });
});
