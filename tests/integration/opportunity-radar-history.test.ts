/**
 * Integration — decision #46: the radar analysis-history contract.
 *
 * The real GET route handler is exercised with a real signed session against
 * the local sqlite test DB (never Turso). Contract under test:
 *  - History is newest-first and hard-bounded to 30 records.
 *  - The persisted `proposals` JSON is returned as a PARSED ARRAY (the UI
 *    re-renders per-proposal geography/horizon badges from it — decision #46
 *    history view). A malformed JSON or a non-array payload degrades to []
 *    instead of crashing the response.
 *  - Backward compatibility: pre-#44 records stored WITHOUT a geography field
 *    pass through untouched (the UI degrades them honestly to «داخل ایران»).
 *  - Ownership: another user's analyses never leak into the list.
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

import { GET as radarHistoryGET } from "@/app/api/opportunities/radar/route";

let userA: { id: string };
let userB: { id: string };
let newFormatRecordId: string;
let oldFormatRecordId: string;
let corruptRecordId: string;

// A #44-format proposal (with geography) and a pre-#44 one (without).
const NEW_FORMAT_PROPOSALS = [
  {
    title: "فروش محصول دیجیتال به مشتری جهانی",
    description: "بستهٔ راهنمای صادرات دیجیتال",
    revenueModel: "فروش یک‌بارهٔ فایل دیجیتال",
    horizon: "QUICK_WIN",
    basis: "CATEGORY_INFER",
    geography: "GLOBAL",
    pros: ["دسترسی به بازار بزرگ‌تر"],
    cons: ["چالش پرداخت ارزی باید صادقانه بررسی شود"],
    suggestedAction: "اعتبارسنجی دستی با ده مشتری خارجی",
    evidenceNeed: "سه نمونه فروش واقعی خارجی",
  },
  {
    title: "فروش حضوری داخل ایران",
    description: "کانال فروش داخلی",
    revenueModel: "فروش مستقیم",
    horizon: "MID_TERM",
    basis: "OWN_DATA",
    geography: "IRAN",
    pros: ["پرداخت سادهٔ داخلی"],
    cons: ["بازار کوچک‌تر"],
    suggestedAction: "مصاحبه با پنج خریدار",
    evidenceNeed: "دو سفارش واقعی داخلی",
  },
];
const OLD_FORMAT_PROPOSALS = [
  {
    title: "فرضیهٔ قدیمی بدون برچسب جغرافیا",
    description: "رکورد پیش از تصمیم #۴۴",
    revenueModel: "اشتراک ماهانه",
    horizon: "LONG_TERM",
    basis: "CATEGORY_INFER",
    pros: ["نمونهٔ قدیمی"],
    cons: ["بدون geography"],
    suggestedAction: "بازبینی دستی",
    evidenceNeed: "یک اعتبارسنجی واقعی",
  },
];

beforeAll(async () => {
  const makeUser = async (name: string) =>
    db.user.create({
      data: {
        email: `test-radar-history-${Date.now()}-${name}@focusos.local`,
        name: `Radar History ${name}`,
        passwordHash: "x",
        settings: { create: { timezone: "Asia/Tehran", dailyCapacityMinutes: 180 } },
      },
    });
  userA = await makeUser("A");
  userB = await makeUser("B");

  const base = Date.now();
  const at = (minutesAgo: number) => new Date(base - minutesAgo * 60_000);

  // Record 1 (newest) — #44 format, two proposals with geography.
  newFormatRecordId = (
    await db.radarAnalysis.create({
      data: {
        userId: userA.id,
        ideaTitle: "ایدهٔ فرمت جدید",
        summary: "خلاصهٔ تحلیل با برچسب جغرافیا",
        proposals: JSON.stringify(NEW_FORMAT_PROPOSALS),
        source: "test-model",
        createdAt: at(0),
      },
    })
  ).id;

  // Record 2 — pre-#44 format: no geography field at all.
  oldFormatRecordId = (
    await db.radarAnalysis.create({
      data: {
        userId: userA.id,
        ideaTitle: "ایدهٔ فرمت قدیمی",
        summary: "خلاصهٔ قدیمی",
        proposals: JSON.stringify(OLD_FORMAT_PROPOSALS),
        source: "old-model",
        createdAt: at(1),
      },
    })
  ).id;

  // Record 3 — corrupt proposals payload (valid JSON, not an array).
  corruptRecordId = (
    await db.radarAnalysis.create({
      data: {
        userId: userA.id,
        ideaTitle: "ایدهٔ خراب",
        summary: "خلاصهٔ خراب",
        proposals: '{"not":"an-array"}',
        source: "broken",
        createdAt: at(2),
      },
    })
  ).id;

  // 28 filler records so A has 31 total → the GET cap of 30 must hold.
  const fillers = Array.from({ length: 28 }, (_, i) => ({
    userId: userA.id,
    ideaTitle: `ایدهٔ پرکنندهٔ ${i + 1}`,
    summary: "خلاصهٔ پرکننده",
    proposals: "[]",
    source: "filler",
    createdAt: at(3 + i),
  }));
  await db.radarAnalysis.createMany({ data: fillers });

  // B has exactly one analysis — it must never appear in A's history.
  await db.radarAnalysis.create({
    data: {
      userId: userB.id,
      ideaTitle: "ایدهٔ کاربر دیگر",
      summary: "خلاصهٔ کاربر دیگر",
      proposals: JSON.stringify(NEW_FORMAT_PROPOSALS),
      source: "other",
      createdAt: at(0),
    },
  });
});

async function asUser<T>(userId: string, fn: () => Promise<T>): Promise<T> {
  state.token = await signSession(userId, 0);
  return fn();
}

function req(): NextRequest {
  return new NextRequest("http://localhost/api/opportunities/radar");
}

async function historyOf(userId: string): Promise<Record<string, unknown>[]> {
  state.token = await signSession(userId, 0);
  const res = await radarHistoryGET(req());
  const json = (await res.json()) as { ok: boolean; data: { history: Record<string, unknown>[] } };
  expect(json.ok).toBe(true);
  return json.data.history;
}

describe("GET /api/opportunities/radar — analysis history (decision #46)", () => {
  it("returns newest-first history capped at 30", async () => {
    const history = await historyOf(userA.id);
    expect(history.length).toBe(30);
    expect(history[0].id).toBe(newFormatRecordId);
    expect(history[1].id).toBe(oldFormatRecordId);
    expect(history[2].id).toBe(corruptRecordId);
  });

  it("returns parsed proposal arrays so the UI can re-render geography/horizon badges", async () => {
    const history = await historyOf(userA.id);
    const newest = history[0];
    const proposals = newest.proposals as Array<Record<string, unknown>>;
    expect(Array.isArray(proposals)).toBe(true);
    expect(proposals.length).toBe(2);
    const globalOne = proposals.find((p) => p.title === NEW_FORMAT_PROPOSALS[0].title);
    expect(globalOne?.geography).toBe("GLOBAL");
    const iranOne = proposals.find((p) => p.title === NEW_FORMAT_PROPOSALS[1].title);
    expect(iranOne?.geography).toBe("IRAN");
    // The fields the #46 history view renders must all be present.
    for (const p of proposals) {
      expect(typeof p.title).toBe("string");
      expect(typeof p.revenueModel).toBe("string");
      expect(typeof p.horizon).toBe("string");
    }
  });

  it("passes pre-#44 records through untouched (no geography field — UI degrades honestly)", async () => {
    const history = await historyOf(userA.id);
    const oldRecord = history.find((h) => h.id === oldFormatRecordId);
    expect(oldRecord).toBeDefined();
    const proposals = oldRecord?.proposals as Array<Record<string, unknown>>;
    expect(proposals.length).toBe(1);
    expect(proposals[0].title).toBe(OLD_FORMAT_PROPOSALS[0].title);
    expect("geography" in proposals[0]).toBe(false);
  });

  it("degrades a corrupt proposals payload to an empty array instead of failing", async () => {
    const history = await historyOf(userA.id);
    const corrupt = history.find((h) => h.id === corruptRecordId);
    expect(corrupt).toBeDefined();
    expect(corrupt?.proposals).toEqual([]);
  });

  it("never leaks another user's analyses", async () => {
    const historyA = await historyOf(userA.id);
    expect(historyA.some((h) => h.ideaTitle === "ایدهٔ کاربر دیگر")).toBe(false);
    const historyB = await historyOf(userB.id);
    expect(historyB.length).toBe(1);
    expect(historyB[0].ideaTitle).toBe("ایدهٔ کاربر دیگر");
    expect(historyB.some((h) => h.ideaTitle === "ایدهٔ فرمت جدید")).toBe(false);
  });
});
