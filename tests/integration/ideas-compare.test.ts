/**
 * Integration tests — GET /api/ideas/compare (wave #56).
 * The real route runs against the local sqlite test DB with a real session:
 * ownership (only the caller's ideas), BACKLOG-and-scored-only filtering
 * (archived / unscored rows are honestly out of the decision), deterministic
 * finalScore-desc order and the defensive unknownCriteria parse.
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

import { GET as compareGET } from "@/app/api/ideas/compare/route";

let userA: { id: string };
let userB: { id: string };

const SCORES = {
  revenue: 80,
  problemIntensity: 65,
  technicalFeasibility: 70,
  lowCapital: 75,
  automation: 55,
  customerReach: 60,
  testSpeed: 85,
  competitiveEdge: 50,
};

async function makeUser(name: string) {
  return db.user.create({
    data: {
      email: `test-ideas-compare-${Date.now()}-${name}@focusos.local`,
      name: `Ideas Compare ${name}`,
      passwordHash: "x",
      settings: { create: { timezone: "Asia/Tehran", dailyCapacityMinutes: 120 } },
    },
  });
}

async function makeScoredIdea(
  userId: string,
  title: string,
  score: Partial<typeof SCORES> & { finalScore: number; unknownCriteria?: string; status?: string },
  // Wave #59 — optional raw deep JSON columns (wave #57 TEXT columns).
  deep?: { revenuePaths?: string; features?: string; competitors?: string }
) {
  const { status, unknownCriteria, ...scoreFields } = score;
  const idea = await db.idea.create({
    data: {
      userId,
      title,
      description: "برای میز مقایسه",
      tags: "[]",
      researchLinks: "[]",
      fieldSources: "{}",
      ...(status ? { status } : {}),
      ...(deep ?? {}),
    },
  });
  await db.ideaScore.create({
    data: {
      ideaId: idea.id,
      userId,
      ...SCORES,
      ...scoreFields,
      unknownCriteria: unknownCriteria ?? "[]",
    },
  });
  return idea;
}

beforeAll(async () => {
  userA = await makeUser("A");
  userB = await makeUser("B");
  // Two scored BACKLOG ideas for A — intentionally created in an order where
  // the lower score is newer, so the finalScore-desc sort is observable.
  await makeScoredIdea(userA.id, "ایدهٔ کم‌امتیاز", { finalScore: 41.5 }, {
    // Wave #59 — a corrupt stored column must degrade honestly on the wire.
    revenuePaths: "{" + "شکسته",
  });
  await makeScoredIdea(userA.id, "ایدهٔ پُرامتیاز", {
    finalScore: 77.2,
    unknownCriteria: JSON.stringify(["competitiveEdge"]),
  }, {
    revenuePaths: JSON.stringify([
      { model: "اشتراک ماهانه", pricing: "۲۰۰ هزار تومان", notes: "" },
      { model: "خرید یک‌باره", pricing: "", notes: "" },
    ]),
    features: JSON.stringify([{ title: "رادار فرصت", detail: "" }]),
    competitors: JSON.stringify([
      { name: "رقیب تحقیق‌شده", url: "https://example.com", capabilities: "", pros: "", cons: "" },
      { name: "رقیب بی‌لینک", url: "", capabilities: "", pros: "", cons: "" },
    ]),
  });
  // Archived + unscored rows must never reach the comparison board.
  await makeScoredIdea(userA.id, "ایدهٔ آرشیوشدهٔ امتیازگرفته", { finalScore: 99, status: "ARCHIVED" });
  await db.idea.create({
    data: {
      userId: userA.id,
      title: "ایدهٔ بدون امتیاز",
      tags: "[]",
      researchLinks: "[]",
      fieldSources: "{}",
    },
  });
  // Another user's scored idea must stay invisible.
  await makeScoredIdea(userB.id, "ایدهٔ کاربر دیگر", { finalScore: 95 });
});

function get(): NextRequest {
  return new NextRequest("http://localhost/api/ideas/compare", { method: "GET" });
}

describe("GET /api/ideas/compare", () => {
  it("rejects an anonymous caller with an honest 401", async () => {
    state.token = "";
    const res = await compareGET(get());
    expect(res.status).toBe(401);
  });

  it("serves only the caller's scored BACKLOG ideas in finalScore-desc order", async () => {
    state.token = await signSession(userA.id, 0);
    const res = await compareGET(get());
    expect(res.status).toBe(200);
    const json: unknown = await res.json();
    const body = json as { data: { ideas: Array<{ title: string; finalScore: number; unknownCriteria: string[] }> } };
    expect(body.data.ideas).toHaveLength(2);
    expect(body.data.ideas.map((i) => i.title)).toEqual(["ایدهٔ پُرامتیاز", "ایدهٔ کم‌امتیاز"]);
    expect(body.data.ideas[0]?.finalScore).toBeCloseTo(77.2, 5);
    // The stored unknownCriteria JSON is parsed defensively into a real list.
    expect(body.data.ideas[0]?.unknownCriteria).toEqual(["competitiveEdge"]);
    expect(body.data.ideas[1]?.unknownCriteria).toEqual([]);
  });

  it("never leaks another user's ideas", async () => {
    state.token = await signSession(userB.id, 0);
    const res = await compareGET(get());
    const json: unknown = await res.json();
    const body = json as { data: { ideas: Array<{ title: string }> } };
    expect(body.data.ideas).toHaveLength(1);
    expect(body.data.ideas[0]?.title).toBe("ایدهٔ کاربر دیگر");
  });

  it("transports the stored deep profile verbatim and degrades a corrupt column to empty arrays (wave #59)", async () => {
    state.token = await signSession(userA.id, 0);
    const res = await compareGET(get());
    expect(res.status).toBe(200);
    const json: unknown = await res.json();
    const body = json as {
      data: { ideas: Array<{ title: string; deepProfile: { revenuePaths: unknown[]; features: unknown[]; competitors: Array<{ name: string; url: string }> } }> };
    };
    const scored = body.data.ideas.find((i) => i.title === "ایدهٔ پُرامتیاز");
    const corrupt = body.data.ideas.find((i) => i.title === "ایدهٔ کم‌امتیاز");
    expect(scored?.deepProfile.revenuePaths).toEqual([
      { model: "اشتراک ماهانه", pricing: "۲۰۰ هزار تومان", notes: "" },
      { model: "خرید یک‌باره", pricing: "", notes: "" },
    ]);
    expect(scored?.deepProfile.features).toEqual([{ title: "رادار فرصت", detail: "" }]);
    expect(scored?.deepProfile.competitors).toEqual([
      { name: "رقیب تحقیق‌شده", url: "https://example.com", capabilities: "", pros: "", cons: "" },
      { name: "رقیب بی‌لینک", url: "", capabilities: "", pros: "", cons: "" },
    ]);
    // A corrupt stored JSON column degrades to an honest empty array —
    // never a crash, never a fabricated row.
    expect(corrupt?.deepProfile.revenuePaths).toEqual([]);
    expect(corrupt?.deepProfile.features).toEqual([]);
    expect(corrupt?.deepProfile.competitors).toEqual([]);
  });
});
