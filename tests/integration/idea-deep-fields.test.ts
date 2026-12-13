/**
 * Integration tests — wave #57 deep idea profile persistence through the REAL
 * API routes (POST /api/ideas, PATCH /api/ideas/[id]). The structured arrays
 * must survive the JSON-stringify boundary, the provenance ledger must treat
 * them like every other AI-tracked field (EXTRACTED until user action,
 * RESEARCHED only with an explicit flag + sourceUrl), and an update without
 * provenance intent must never rewrite the ledger.
 */
import { beforeAll, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { signSession } from "@/lib/auth/session";
import { parseFieldSources } from "@/lib/provenance";

const state = vi.hoisted(() => ({ token: "" }));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (name === "fos_session" ? { value: state.token } : undefined),
  }),
}));

import { POST as ideasPOST } from "@/app/api/ideas/route";
import { PATCH as ideaPATCH } from "@/app/api/ideas/[id]/route";

let userId: string;

async function makeUser(name: string) {
  return db.user.create({
    data: {
      email: `test-deep-idea-${Date.now()}-${name}@focusos.local`,
      name: `Deep Idea ${name}`,
      passwordHash: "x",
      settings: { create: { timezone: "Asia/Tehran", dailyCapacityMinutes: 120 } },
    },
  });
}

function postReq(body: unknown) {
  return new NextRequest("http://localhost/api/ideas", {
    method: "POST",
    body: JSON.stringify(body),
    headers: { "content-type": "application/json" },
  });
}

function patchReq(id: string, body: unknown) {
  return new NextRequest(`http://localhost/api/ideas/${id}`, {
    method: "PATCH",
    body: JSON.stringify(body),
    headers: { "content-type": "application/json" },
  });
}

describe("deep idea profile — API persistence + provenance", () => {
  beforeAll(async () => {
    const user = await makeUser("owner");
    userId = user.id;
    state.token = await signSession(userId, 0);
  });

  it("POST stores the three structured arrays and keeps AI_INTAKE fields EXTRACTED", async () => {
    const res = await ideasPOST(
      postReq({
        title: "فروشگاه آنلاین کیف دست‌دوز",
        problem: "کیف دست‌دوز متمایز در بازار آنلاین کم پیدا می‌شود",
        targetCustomer: "خانم‌های ۲۵ تا ۴۵ سال",
        revenueModel: "فروش مستقیم آنلاین",
        intakeSource: "AI_INTAKE",
        revenuePaths: [
          { model: "اشتراک ماهانه", pricing: "۲۰۰ هزار تومان در ماه", notes: "پس از ۱۰۰ مشتری" },
        ],
        features: [
          { title: "سفارش‌سازی رنگ", detail: "انتخاب رنگ و سایز در صفحهٔ محصول" },
        ],
        competitors: [
          {
            name: "فروشگاه‌های حضوری کیف",
            url: "",
            capabilities: "لمس فیزیکی محصول",
            pros: "اعتماد بیشتر مشتری",
            cons: "قیمت بالاتر و تنوع کمتر",
          },
        ],
      })
    );
    expect(res.status).toBe(200);
    const { idea } = ((await res.json()) as { data: { idea: { id: string; features: string } } }).data;
    expect(idea).toBeTruthy();

    const stored = await db.idea.findUniqueOrThrow({ where: { id: idea.id } });
    const features = JSON.parse(stored.features) as Array<{ title: string; detail: string }>;
    const competitors = JSON.parse(stored.competitors) as Array<{ name: string; cons: string }>;
    const revenuePaths = JSON.parse(stored.revenuePaths) as Array<{ model: string; notes: string }>;
    expect(features).toHaveLength(1);
    expect(features[0].title).toBe("سفارش‌سازی رنگ");
    expect(competitors[0].cons).toContain("تنوع کمتر");
    expect(revenuePaths[0].model).toBe("اشتراک ماهانه");

    // The ledger tracks the deep fields like every other AI-tracked field.
    const ledger = parseFieldSources(stored.fieldSources);
    expect(ledger.features.tag).toBe("EXTRACTED");
    expect(ledger.competitors.tag).toBe("EXTRACTED");
    expect(ledger.revenuePaths.tag).toBe("EXTRACTED");
  });

  it("PATCH replaces arrays and honors the explicit RESEARCHED flag on competitors", async () => {
    const created = await ideasPOST(
      postReq({
        title: "وب‌سایت آموزش قلاب‌بافی",
        intakeSource: "MANUAL",
        competitors: [{ name: "رقیب قدیمی", url: "", capabilities: "", pros: "", cons: "تاریخ منقضی" }],
      })
    );
    const { idea } = ((await created.json()) as { data: { idea: { id: string } } }).data;

    const res = await ideaPATCH(
      patchReq(idea.id, {
        competitors: [
          {
            name: "آموزش‌های یوتیوب رایگان",
            url: "https://example.com/youtube-stats",
            capabilities: "ویدئوهای رایگان",
            pros: "هزینهٔ صفر برای کاربر",
            cons: "بدون پشتیبانی و مسیر یادگیری منسجم",
          },
        ],
        features: [{ title: "نقشهٔ راه گام‌به‌گام", detail: "از صفر تا اولین فروش" }],
        confirmedFields: ["features", "competitors"],
        fieldFlags: { competitors: { tag: "RESEARCHED", sourceUrl: "https://example.com/youtube-stats" } },
      }),
      { params: Promise.resolve({ id: idea.id }) }
    );
    expect(res.status).toBe(200);

    const stored = await db.idea.findUniqueOrThrow({ where: { id: idea.id } });
    const competitors = JSON.parse(stored.competitors) as Array<{ name: string; cons: string }>;
    expect(competitors).toHaveLength(1);
    expect(competitors[0].name).toBe("آموزش‌های یوتیوب رایگان");
    const features = JSON.parse(stored.features) as Array<{ title: string }>;
    expect(features[0].title).toBe("نقشهٔ راه گام‌به‌گام");

    const ledger = parseFieldSources(stored.fieldSources);
    expect(ledger.competitors).toMatchObject({
      tag: "RESEARCHED",
      sourceUrl: "https://example.com/youtube-stats",
    });
    expect(ledger.features.tag).toBe("USER_CONFIRMED");
  });

  it("a PATCH without provenance intent keeps the existing ledger untouched", async () => {
    const created = await ideasPOST(
      postReq({ title: "سرویس بسته‌بندی هدیه", intakeSource: "MANUAL" })
    );
    const { idea } = ((await created.json()) as { data: { idea: { id: string; fieldSources: string } } }).data;
    const before = idea.fieldSources;

    const res = await ideaPATCH(
      patchReq(idea.id, { revenuePaths: [{ model: "کمیسیون از فروش", pricing: "۱۰٪ هر سفارش", notes: "" }] }),
      { params: Promise.resolve({ id: idea.id }) }
    );
    expect(res.status).toBe(200);

    const stored = await db.idea.findUniqueOrThrow({ where: { id: idea.id } });
    const revenuePaths = JSON.parse(stored.revenuePaths) as Array<{ model: string }>;
    expect(revenuePaths).toHaveLength(1);
    expect(revenuePaths[0].model).toBe("کمیسیون از فروش");
    expect(stored.fieldSources).toBe(before); // untouched — no invented confirmations
  });
});
